<?php

namespace App\Http\Controllers\Api\Lecturer;

use App\Http\Controllers\Controller;
use App\Http\Requests\Lecturer\BeginSessionMaterialUploadRequest;
use App\Services\AssignmentUploadPolicy;
use App\Services\ClassSessionAttendanceService;
use App\Services\GoogleDriveStorageService;
use App\Support\ApiResponse;
use Illuminate\Cache\LockTimeoutException;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

class SessionMaterialUploadController extends Controller
{
    public function __construct(
        private readonly ClassSessionAttendanceService $attendanceService,
        private readonly GoogleDriveStorageService $drive,
        private readonly AssignmentUploadPolicy $uploadPolicy,
    ) {}

    public function begin(BeginSessionMaterialUploadRequest $request, int $sessionId): JsonResponse
    {
        $this->attendanceService->authorizeSessionMaterial($request->user(), $sessionId);
        $data = $request->validated();
        $this->uploadPolicy->metadata($data['file_name'], $data['mime_type'], (int) $data['size']);
        $name = $this->safeFileName($data['file_name']);

        try {
            $uploadUri = $this->drive->beginUpload($name, $data['mime_type'], (int) $data['size']);
        } catch (\Throwable $exception) {
            report($exception);
            return ApiResponse::error('CLOUD_STORAGE_UNAVAILABLE', 'Materi gagal disiapkan untuk diunggah.', 503);
        }

        $uploadId = (string) Str::uuid();
        Cache::put($this->cacheKey($uploadId), [
            'user_id' => $request->user()->id,
            'session_id' => $sessionId,
            'upload_uri' => Crypt::encryptString($uploadUri),
            'file_name' => $name,
            'mime_type' => $data['mime_type'],
            'size' => (int) $data['size'],
            'next_offset' => 0,
        ], now()->addHours(6));

        return ApiResponse::success([
            'upload_id' => $uploadId,
            'chunk_size' => AssignmentUploadPolicy::CHUNK_BYTES,
            'next_offset' => 0,
        ], 'Sesi upload materi siap.');
    }

    public function uploadChunk(Request $request, string $uploadId): JsonResponse
    {
        $key = $this->cacheKey($uploadId);
        try {
            return Cache::lock($key.':lock', 1200)->block(10, fn () => $this->processChunk($request, $uploadId, $key));
        } catch (LockTimeoutException) {
            ApiResponse::throwError('UPLOAD_CHUNK_IN_PROGRESS', 'Potongan upload sebelumnya masih diproses.', 409);
        }
    }

    private function processChunk(Request $request, string $uploadId, string $key): JsonResponse
    {
        $state = Cache::get($key);
        if (! is_array($state) || (int) $state['user_id'] !== (int) $request->user()->id) {
            ApiResponse::throwError('UPLOAD_SESSION_NOT_FOUND', 'Sesi upload materi tidak ditemukan atau sudah kedaluwarsa.', 404);
        }
        $this->attendanceService->authorizeSessionMaterial($request->user(), (int) $state['session_id']);

        $range = (string) $request->header('Content-Range', '');
        if (! preg_match('/^bytes (\d+)-(\d+)\/(\d+)$/', $range, $matches)) {
            ApiResponse::throwError('UPLOAD_RANGE_INVALID', 'Rentang data upload tidak valid.', 422);
        }
        [$start, $end, $total] = [(int) $matches[1], (int) $matches[2], (int) $matches[3]];
        $content = $request->getContent();
        $length = strlen($content);
        $expectedLength = min(AssignmentUploadPolicy::CHUNK_BYTES, $total - $start);
        if ($start !== (int) $state['next_offset'] || $total !== (int) $state['size']
            || $start % AssignmentUploadPolicy::CHUNK_BYTES !== 0
            || $length !== $expectedLength || $end - $start + 1 !== $length || $end !== $start + $length - 1) {
            ApiResponse::throwError('UPLOAD_RANGE_INVALID', 'Rentang data upload tidak sesuai sesi.', 422, [
                'next_offset' => (int) $state['next_offset'],
            ]);
        }

        try {
            $response = $this->drive->uploadChunk(
                Crypt::decryptString($state['upload_uri']), $content, $start, $end, $total, $state['mime_type']
            );
        } catch (\Throwable $exception) {
            report($exception);
            ApiResponse::throwError('CLOUD_STORAGE_UNAVAILABLE', 'Upload terputus. Coba unggah kembali.', 503);
        }

        if ($response->status() === 308) {
            $rangeHeader = $response->header('Range');
            $nextOffset = preg_match('/bytes=0-(\d+)/', $rangeHeader, $rangeMatch)
                ? (int) $rangeMatch[1] + 1
                : $end + 1;
            $state['next_offset'] = $nextOffset;
            Cache::put($key, $state, now()->addHours(6));
            return ApiResponse::success(['complete' => false, 'next_offset' => $nextOffset], 'Potongan materi diterima.');
        }

        $fileId = $response->json('id');
        if (! in_array($response->status(), [200, 201], true) || ! is_string($fileId)
            || (int) $response->json('size', 0) !== $total) {
            if (is_string($fileId)) $this->deleteDriveFile($fileId);
            Cache::forget($key);
            ApiResponse::throwError('CLOUD_STORAGE_UNAVAILABLE', 'Google Drive belum menerima seluruh berkas.', 502);
        }

        $tempPath = tempnam(sys_get_temp_dir(), 'siasat-session-material-');
        if (! $tempPath) {
            $this->deleteDriveFile($fileId);
            Cache::forget($key);
            ApiResponse::throwError('UPLOAD_SCAN_FAILED', 'Berkas tidak dapat diperiksa.', 503);
        }

        try {
            set_time_limit(1200);
            $this->drive->downloadTo($fileId, $tempPath);
            clearstatcache(true, $tempPath);
            if (filesize($tempPath) !== $total) {
                ApiResponse::throwError('UPLOAD_DOWNLOAD_INCOMPLETE', 'Salinan materi dari Google Drive belum lengkap.', 502);
            }
            $this->uploadPolicy->verify($tempPath, $state['file_name'], $state['mime_type']);
            $this->scanFile($tempPath);
            $session = $this->attendanceService->saveSessionMaterialFile($request->user(), (int) $state['session_id'], [
                'id' => $fileId,
                'name' => $state['file_name'],
                'mime_type' => $state['mime_type'],
                'size' => $total,
            ]);
        } catch (\Throwable $exception) {
            $this->deleteDriveFile($fileId);
            Cache::forget($key);
            throw $exception;
        } finally {
            @unlink($tempPath);
        }

        Cache::forget($key);
        return ApiResponse::success(['complete' => true, 'session' => $session], 'Materi pertemuan berhasil diunggah.');
    }

    public function abort(Request $request, string $uploadId): JsonResponse
    {
        $key = $this->cacheKey($uploadId);
        $state = Cache::get($key);
        if (is_array($state) && (int) $state['user_id'] === (int) $request->user()->id) {
            Cache::forget($key);
        }
        return ApiResponse::success(null, 'Sesi upload materi dihentikan.');
    }

    private function scanFile(string $path): void
    {
        if (! config('cloudstorage.google.clamav_enabled')) return;
        $binary = config('cloudstorage.google.clamav_binary');
        if (! $binary) ApiResponse::throwError('UPLOAD_SCAN_UNAVAILABLE', 'Pemindai keamanan berkas belum dikonfigurasi.', 503);

        $process = new Process([$binary, '--no-summary', '--max-filesize=600M', '--max-scansize=1G', '--max-files=10000', '--max-recursion=16', $path]);
        $process->setTimeout(900);
        try {
            $process->run();
        } catch (\Throwable $exception) {
            report($exception);
            ApiResponse::throwError('UPLOAD_SCAN_FAILED', 'Berkas tidak dapat diperiksa keamanannya.', 503);
        }
        if ($process->getExitCode() === 1) ApiResponse::throwError('UPLOAD_MALWARE_DETECTED', 'Berkas terdeteksi mengandung malware.', 422);
        if (! $process->isSuccessful()) ApiResponse::throwError('UPLOAD_SCAN_FAILED', 'Berkas tidak dapat diperiksa keamanannya.', 503);
    }

    private function safeFileName(string $name): string
    {
        $name = preg_replace('/[^\pL\pN._ -]+/u', '_', basename($name)) ?: 'materi-kuliah';
        $name = trim($name, " .\t\n\r\0\x0B");
        return mb_substr($name !== '' ? $name : 'materi-kuliah', 0, 180);
    }

    private function deleteDriveFile(string $fileId): void
    {
        try { $this->drive->delete($fileId); } catch (\Throwable $exception) { report($exception); }
    }

    private function cacheKey(string $uploadId): string
    {
        if (! Str::isUuid($uploadId)) {
            ApiResponse::throwError('UPLOAD_SESSION_NOT_FOUND', 'Sesi upload materi tidak ditemukan.', 404);
        }
        return 'session-material-upload:'.hash('sha256', $uploadId);
    }
}
