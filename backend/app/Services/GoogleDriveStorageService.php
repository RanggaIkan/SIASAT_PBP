<?php

namespace App\Services;

use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Facades\Http;
use Illuminate\Http\Client\Response;
use RuntimeException;

class GoogleDriveStorageService
{
    private const API = 'https://www.googleapis.com/drive/v3';
    private const UPLOAD_API = 'https://www.googleapis.com/upload/drive/v3';

    public function beginUpload(string $safeName, string $mimeType, int $size): string
    {
        $token = $this->accessToken();
        $metadata = ['name' => $safeName];

        $start = Http::timeout(30)->withToken($token)
            ->withHeaders([
                'Content-Type' => 'application/json; charset=UTF-8',
                'X-Upload-Content-Type' => $mimeType,
                'X-Upload-Content-Length' => (string) $size,
            ])
            ->post(self::UPLOAD_API.'/files?uploadType=resumable&fields=id,name,mimeType,size', $metadata);

        $location = $start->header('Location');
        $parts = is_string($location) ? parse_url($location) : false;
        if (! $start->successful() || ! $parts || ($parts['scheme'] ?? '') !== 'https'
            || ($parts['host'] ?? '') !== 'www.googleapis.com'
            || ! str_starts_with($parts['path'] ?? '', '/upload/drive/v3/')) {
            throw new RuntimeException('Google Drive gagal menyiapkan sesi upload.');
        }

        return $location;
    }

    public function uploadChunk(string $location, string $content, int $start, int $end, int $total, string $mimeType): Response
    {
        return Http::timeout(180)->withToken($this->accessToken())
            ->withOptions(['allow_redirects' => false])
            ->withHeaders([
                'Content-Length' => (string) strlen($content),
                'Content-Range' => "bytes {$start}-{$end}/{$total}",
            ])
            ->withBody($content, $mimeType)
            ->put($location);
    }

    public function downloadTo(string $fileId, string $path): void
    {
        $response = Http::timeout(900)->withToken($this->accessToken())
            ->withOptions(['sink' => $path, 'stream' => true])
            ->get(self::API.'/files/'.rawurlencode($fileId), ['alt' => 'media']);
        if (! $response->successful()) {
            throw new RuntimeException('Google Drive gagal mengambil berkas.');
        }
    }

    public function stream(string $fileId, ?string $range = null): Response
    {
        $request = Http::timeout(900)->withToken($this->accessToken())
            ->withOptions(['stream' => true]);
        if ($range) {
            $request = $request->withHeaders(['Range' => $range]);
        }

        return $request->get(self::API.'/files/'.rawurlencode($fileId), ['alt' => 'media']);
    }

    public function delete(string $fileId): void
    {
        Http::timeout(30)->withToken($this->accessToken())
            ->delete(self::API.'/files/'.rawurlencode($fileId));
    }

    private function accessToken(): string
    {
        $clientId = config('cloudstorage.google.client_id');
        $clientSecret = config('cloudstorage.google.client_secret');
        $refreshToken = config('cloudstorage.google.refresh_token');
        if (! $clientId || ! $clientSecret || ! $refreshToken) {
            throw new RuntimeException('Google Drive belum dikonfigurasi.');
        }

        $encrypted = Cache::remember('cloudstorage.google.access_token', now()->addMinutes(50), function () use ($clientId, $clientSecret, $refreshToken) {
            $response = Http::asForm()->timeout(20)->post('https://oauth2.googleapis.com/token', [
                'client_id' => $clientId,
                'client_secret' => $clientSecret,
                'refresh_token' => $refreshToken,
                'grant_type' => 'refresh_token',
            ]);

            if (! $response->successful() || ! $response->json('access_token')) {
                throw new RuntimeException('Autentikasi Google Drive gagal.');
            }

            return Crypt::encryptString((string) $response->json('access_token'));
        });

        return Crypt::decryptString($encrypted);
    }
}
