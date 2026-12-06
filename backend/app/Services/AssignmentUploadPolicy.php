<?php

namespace App\Services;

use App\Support\ApiResponse;
use ZipArchive;

class AssignmentUploadPolicy
{
    public const CHUNK_BYTES = 4_194_304;

    private const ALLOWED = [
        'pdf' => ['application/pdf', 52_428_800],
        'doc' => ['application/msword', 52_428_800],
        'docx' => ['application/vnd.openxmlformats-officedocument.wordprocessingml.document', 52_428_800],
        'ppt' => ['application/vnd.ms-powerpoint', 52_428_800],
        'pptx' => ['application/vnd.openxmlformats-officedocument.presentationml.presentation', 52_428_800],
        'jpg' => ['image/jpeg', 20_971_520],
        'jpeg' => ['image/jpeg', 20_971_520],
        'png' => ['image/png', 20_971_520],
        'webp' => ['image/webp', 20_971_520],
        'mp4' => ['video/mp4', 524_288_000],
    ];

    public function extensions(): array
    {
        return array_keys(self::ALLOWED);
    }

    public function metadata(string $name, string $mime, int $size): array
    {
        $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        $rule = self::ALLOWED[$extension] ?? null;
        if (! $rule || $mime !== $rule[0] || $size < 1 || $size > $rule[1]) {
            ApiResponse::throwError('UPLOAD_METADATA_INVALID', 'Format, tipe, atau ukuran berkas tidak sesuai batas.', 422, [
                'file' => ['PDF/DOC/DOCX/PPT/PPTX maks. 50 MB, gambar maks. 20 MB, MP4 maks. 500 MB.'],
            ]);
        }

        return ['extension' => $extension, 'mime_type' => $rule[0], 'size' => $rule[1]];
    }

    public function verify(string $path, string $name, string $declaredMime): void
    {
        $extension = strtolower(pathinfo($name, PATHINFO_EXTENSION));
        $rule = self::ALLOWED[$extension] ?? null;
        $size = filesize($path);
        if (! $rule || $declaredMime !== $rule[0] || $size === false || $size > $rule[1]) {
            ApiResponse::throwError('UPLOAD_CONTENT_INVALID', 'Isi berkas tidak sesuai format atau batas ukuran.', 422);
        }

        $handle = fopen($path, 'rb');
        $header = $handle ? fread($handle, 16) : false;
        if ($handle) fclose($handle);
        if (! is_string($header)) {
            ApiResponse::throwError('UPLOAD_CONTENT_INVALID', 'Berkas tidak dapat dibaca.', 422);
        }

        if ($extension === 'pdf') {
            if (! str_starts_with($header, '%PDF-') || $this->pdfHasActiveAction($path)) {
                ApiResponse::throwError('UPLOAD_ACTIVE_CONTENT', 'PDF tidak valid atau berisi aksi aktif yang tidak diizinkan.', 422);
            }
            return;
        }

        if (in_array($extension, ['jpg', 'jpeg', 'png', 'webp'], true)) {
            $image = @getimagesize($path);
            $finfoMime = (new \finfo(FILEINFO_MIME_TYPE))->file($path);
            if (! is_array($image) || ($image['mime'] ?? null) !== $rule[0] || $finfoMime !== $rule[0]
                || $image[0] > 10_000 || $image[1] > 10_000 || $image[0] * $image[1] > 40_000_000) {
                ApiResponse::throwError('UPLOAD_IMAGE_INVALID', 'Isi gambar tidak valid atau dimensinya terlalu besar.', 422);
            }
            return;
        }

        if ($extension === 'mp4') {
            $finfoMime = (new \finfo(FILEINFO_MIME_TYPE))->file($path);
            if (substr($header, 4, 4) !== 'ftyp' || ! in_array($finfoMime, ['video/mp4', 'application/mp4'], true)) {
                ApiResponse::throwError('UPLOAD_VIDEO_INVALID', 'Isi video tidak sesuai dengan format MP4.', 422);
            }
            return;
        }

        if (in_array($extension, ['doc', 'ppt'], true)) {
            $oleSignature = hex2bin('D0CF11E0A1B11AE1');
            if (! str_starts_with($header, $oleSignature)) {
                ApiResponse::throwError('UPLOAD_OFFICE_INVALID', 'Isi dokumen Office lama tidak valid.', 422);
            }
            return;
        }

        $zip = new ZipArchive;
        if ($zip->open($path) !== true) {
            ApiResponse::throwError('UPLOAD_OFFICE_INVALID', 'Dokumen Office tidak valid.', 422);
        }
        $requiredEntry = $extension === 'docx' ? 'word/document.xml' : 'ppt/presentation.xml';
        $hasContentTypes = $zip->locateName('[Content_Types].xml') !== false;
        $hasDocument = $zip->locateName($requiredEntry) !== false;
        $hasMacros = $zip->locateName('word/vbaProject.bin', ZipArchive::FL_NOCASE) !== false
            || $zip->locateName('ppt/vbaProject.bin', ZipArchive::FL_NOCASE) !== false;
        $zip->close();
        if (! $hasContentTypes || ! $hasDocument || $hasMacros) {
            ApiResponse::throwError('UPLOAD_OFFICE_INVALID', 'Dokumen Office tidak valid atau mengandung macro.', 422);
        }
    }

    private function pdfHasActiveAction(string $path): bool
    {
        $contents = @file_get_contents($path);
        if (! is_string($contents)) return true;

        // PDF streams often contain compressed or arbitrary binary data. Do not
        // search those bytes as if they were PDF dictionary names; that causes
        // ordinary documents to be rejected when random stream bytes match a
        // forbidden word. Inspect dictionaries outside streams and decode the
        // common FlateDecode object streams so compressed action dictionaries
        // are still checked.
        $scan = preg_replace_callback(
            '/<<(.*?)>>\s*stream\r?\n(.*?)\r?\nendstream/s',
            static function (array $matches): string {
                $dictionary = $matches[1];
                if (! preg_match('/\/FlateDecode\b/', $dictionary)) return '';

                $decoded = @gzuncompress($matches[2]);
                return is_string($decoded) ? "\n".$decoded."\n" : '';
            },
            $contents
        );
        if (! is_string($scan)) return true;

        // Ignore PDF comments before matching action dictionaries.
        $scan = preg_replace('/%[^\r\n]*/', '', $scan) ?? $scan;

        return preg_match(
            '/\/S\s*\/(?:JavaScript|Launch)\b|\/JS(?=\s*(?:\(|<|\d))|\/Type\s*\/EmbeddedFile\b/',
            $scan
        ) === 1;
    }
}
