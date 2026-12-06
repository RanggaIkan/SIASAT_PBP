<?php

namespace App\Http\Controllers\Api\Student;

use App\Http\Controllers\Controller;
use App\Http\Requests\Student\BeginAssignmentUploadRequest;
use App\Http\Requests\Student\SubmitAssignmentRequest;
use App\Models\AssignmentFileDraft;
use Illuminate\Support\Facades\DB;
use App\Services\AssignmentUploadPolicy;
use App\Services\AssignmentService;
use App\Services\GoogleDriveStorageService;
use App\Support\ApiResponse;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Crypt;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Str;
use Symfony\Component\Process\Process;

class AssignmentController extends Controller
{
    public function __construct(
        private readonly AssignmentService $assignmentService,
        private readonly GoogleDriveStorageService $drive,
        private readonly AssignmentUploadPolicy $uploadPolicy,
    ) {}

    public function index(Request $request): JsonResponse
    {
        return ApiResponse::success(
            $this->assignmentService->studentIndex($request->user()),
            'Daftar tugas berhasil dimuat.'
        );
    }

    public function submit(SubmitAssignmentRequest $request, int $assignmentId): JsonResponse
    {
        $assignment = $this->assignmentService->assertStudentCanSubmit($request->user(), $assignmentId);
        $oldFileId = $assignment->submissions()->where('student_id', $request->user()->student->id)->value('storage_file_id');
        $data = $this->assignmentService->submit($request->user(), $assignmentId, $request->validated('drive_url'));
        if ($oldFileId) {
            try {
                $this->drive->delete($oldFileId);
            } catch (\Throwable $exception) {
                report($exception);
            }
        }

        return ApiResponse::success(
            $data,
            'Link pengumpulan berhasil disimpan.'
        );
    }

    public function beginUpload(BeginAssignmentUploadRequest $request, int $assignmentId): JsonResponse
    {
        $assignment = $this->assignmentService->assertStudentCanSubmit($request->user(), $assignmentId);
        $data = $request->validated();
        $this->uploadPolicy->metadata($data['file_name'], $data['mime_type'], (int) $data['size']);
        $safeName = $this->safeFileName($data['file_name']);

        try {
            $uploadUri = $this->drive->beginUpload($safeName, $data['mime_type'], (int) $data['size']);
        } catch (\Throwable $exception) {
            report($exception);
            return ApiResponse::error('CLOUD_STORAGE_UNAVAILABLE', $exception->getMessage() === 'Google Drive belum dikonfigurasi.'
                ? 'Penyimpanan tugas belum dikonfigurasi.'
                : 'Berkas gagal diunggah. Coba lagi beberapa saat lagi.', 503);
        }

        $sessionId = (string) Str::uuid();
        Cache::put($this->uploadCacheKey($sessionId), [
            'user_id' => $request->user()->id,
            'student_id' => $request->user()->student->id,
            'assignment_id' => $assignment->id,
            'upload_uri' => Crypt::encryptString($uploadUri),
            'file_name' => $safeName,
            'mime_type' => $data['mime_type'],
            'size' => (int) $data['size'],
            'next_offset' => 0,
        ], now()->addHours(6));

        return ApiResponse::success([
            'upload_id' => $sessionId,
            'chunk_size' => AssignmentUploadPolicy::CHUNK_BYTES,
            'next_offset' => 0,
        ], 'Sesi upload siap.');
    }

    public function uploadChunk(Request $request, string $uploadId): JsonResponse
    {
        $key = $this->uploadCacheKey($uploadId);
        try {
            return Cache::lock($key.':lock', 1200)->block(10, fn () => $this->processChunk($request, $uploadId));
        } catch (\Illuminate\Contracts\Cache\LockTimeoutException) {
            ApiResponse::throwError('UPLOAD_CHUNK_IN_PROGRESS', 'Potongan upload sebelumnya masih diproses.', 409);
        }
    }

    private function processChunk(Request $request, string $uploadId): JsonResponse
    {
        $key = $this->uploadCacheKey($uploadId);
        $state = Cache::get($key);
        if (! is_array($state) || (int) $state['user_id'] !== (int) $request->user()->id) {
            ApiResponse::throwError('UPLOAD_SESSION_NOT_FOUND', 'Sesi upload tidak ditemukan atau sudah kedaluwarsa.', 404);
        }

        $this->assignmentService->assertStudentCanSubmit($request->user(), (int) $state['assignment_id']);
        if ((int) $request->user()->student?->id !== (int) $state['student_id']) {
            ApiResponse::throwError('UPLOAD_SESSION_FORBIDDEN', 'Sesi upload tidak berlaku untuk akun ini.', 403);
        }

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
            $driveResponse = $this->drive->uploadChunk(
                Crypt::decryptString($state['upload_uri']), $content, $start, $end, $total, $state['mime_type']
            );
        } catch (\Throwable $exception) {
            report($exception);
            ApiResponse::throwError('CLOUD_STORAGE_UNAVAILABLE', 'Upload terputus. Coba ulangi pengumpulan.', 503);
        }

        if ($driveResponse->status() === 308) {
            $rangeHeader = $driveResponse->header('Range');
            $acknowledged = preg_match('/bytes=0-(\d+)/', $rangeHeader, $rangeMatch)
                ? ((int) $rangeMatch[1] + 1)
                : ($end + 1);
            $state['next_offset'] = $acknowledged;
            Cache::put($key, $state, now()->addHours(6));

            return ApiResponse::success(['complete' => false, 'next_offset' => $acknowledged], 'Potongan berkas diterima.');
        }

        $uploadedId = $driveResponse->json('id');
        if (! in_array($driveResponse->status(), [200, 201], true) || ! is_string($uploadedId)
            || (int) $driveResponse->json('size', 0) !== $total) {
            if (is_string($uploadedId)) {
                try { $this->drive->delete($uploadedId); } catch (\Throwable $exception) { report($exception); }
            }
            Cache::forget($key);
            ApiResponse::throwError('CLOUD_STORAGE_UNAVAILABLE', 'Google Drive belum menerima seluruh berkas.', 502);
        }

        $tempPath = tempnam(sys_get_temp_dir(), 'siasat-assignment-');
        if (! $tempPath) {
            $this->drive->delete($uploadedId);
            Cache::forget($key);
            ApiResponse::throwError('UPLOAD_SCAN_FAILED', 'Berkas tidak dapat diperiksa.', 503);
        }

        try {
            set_time_limit(1200);
            $this->drive->downloadTo($uploadedId, $tempPath);
            clearstatcache(true, $tempPath);
            if (filesize($tempPath) !== $total) {
                ApiResponse::throwError('UPLOAD_DOWNLOAD_INCOMPLETE', 'Salinan berkas dari Google Drive belum lengkap. Coba unggah kembali.', 502);
            }
            $this->uploadPolicy->verify($tempPath, $state['file_name'], $state['mime_type']);
            $this->scanFile($tempPath);
            [$draft, $oldFileId] = DB::transaction(function () use ($request, $state, $uploadedId, $total) {
                $request->user()->student()->lockForUpdate()->firstOrFail();
                $assignment = $this->assignmentService->assertStudentCanSubmit($request->user(), $state['assignment_id']);
                $previous = $assignment->fileDrafts()->where('student_id', $state['student_id'])->lockForUpdate()->first();
                $previous?->delete();
                $draft = $assignment->fileDrafts()->create([
                    'student_id' => $state['student_id'],
                    'storage_file_id' => $uploadedId,
                    'file_name' => $state['file_name'],
                    'file_mime_type' => $state['mime_type'],
                    'file_size' => $total,
                ]);
                return [$draft, $previous?->storage_file_id];
            });
        } catch (\Throwable $exception) {
            try { $this->drive->delete($uploadedId); } catch (\Throwable $cleanupError) { report($cleanupError); }
            Cache::forget($key);
            throw $exception;
        } finally {
            @unlink($tempPath);
        }

        if ($oldFileId && $oldFileId !== $uploadedId) {
            try { $this->drive->delete($oldFileId); } catch (\Throwable $exception) { report($exception); }
        }
        Cache::forget($key);

        return ApiResponse::success(['complete' => true, 'draft' => $draft], 'Berkas tugas berhasil diunggah.');
    }

    public function confirmDraft(Request $request, int $draftId): JsonResponse
    {
        [$assignment, $previous] = DB::transaction(function () use ($request, $draftId) {
            $draft = AssignmentFileDraft::where('student_id', $request->user()->student?->id)
                ->lockForUpdate()->findOrFail($draftId);
            $assignment = $this->assignmentService->assertStudentCanSubmit($request->user(), $draft->assignment_id);
            $previous = $assignment->submissions()->where('student_id', $draft->student_id)->value('storage_file_id');
            $updated = $this->assignmentService->submitFile($request->user(), $assignment->id, [
                'id' => $draft->storage_file_id,
                'name' => $draft->file_name,
                'mime_type' => $draft->file_mime_type,
                'size' => $draft->file_size,
            ]);
            $draft->delete();
            return [$updated, $previous];
        });
        if ($previous) {
            try { $this->drive->delete($previous); } catch (\Throwable $exception) { report($exception); }
        }
        return ApiResponse::success($assignment, 'Tugas berhasil dikumpulkan.');
    }

    public function discardDraft(Request $request, int $draftId): JsonResponse
    {
        $fileId = DB::transaction(function () use ($request, $draftId) {
            $draft = AssignmentFileDraft::where('student_id', $request->user()->student?->id)
                ->lockForUpdate()->findOrFail($draftId);
            $draft->delete();
            return $draft->storage_file_id;
        });
        try { $this->drive->delete($fileId); } catch (\Throwable $exception) { report($exception); }
        return ApiResponse::success(null, 'Lampiran dihapus.');
    }

    public function abortUpload(Request $request, string $uploadId): JsonResponse
    {
        $key = $this->uploadCacheKey($uploadId);
        $state = Cache::get($key);
        if (is_array($state) && (int) $state['user_id'] === (int) $request->user()->id) {
            Cache::forget($key);
        }

        return ApiResponse::success(null, 'Sesi upload dihentikan.');
    }

    private function safeFileName(string $name): string
    {
        $name = preg_replace('/[^\pL\pN._ -]+/u', '_', basename($name)) ?: 'berkas-tugas';
        $name = trim($name, " .\t\n\r\0\x0B");

        return mb_substr($name !== '' ? $name : 'berkas-tugas', 0, 180);
    }

    private function scanFile(string $path): void
    {
        if (! config('cloudstorage.google.clamav_enabled')) {
            return;
        }

        $binary = config('cloudstorage.google.clamav_binary');
        if (! $binary) {
            ApiResponse::throwError('UPLOAD_SCAN_UNAVAILABLE', 'Pemindai keamanan berkas belum dikonfigurasi.', 503);
        }

        $process = new Process([
            $binary, '--no-summary', '--max-filesize=600M', '--max-scansize=1G',
            '--max-files=10000', '--max-recursion=16', $path,
        ]);
        $process->setTimeout(900);
        try {
            $process->run();
        } catch (\Throwable $exception) {
            report($exception);
            ApiResponse::throwError('UPLOAD_SCAN_FAILED', 'Berkas tidak dapat diperiksa keamanannya.', 503);
        }
        if ($process->getExitCode() === 1) {
            ApiResponse::throwError('UPLOAD_MALWARE_DETECTED', 'Berkas terdeteksi mengandung malware.', 422);
        }
        if (! $process->isSuccessful()) {
            report(new \RuntimeException('ClamAV scanner tidak dapat memeriksa berkas.'));
            ApiResponse::throwError('UPLOAD_SCAN_FAILED', 'Berkas tidak dapat diperiksa keamanannya.', 503);
        }
    }

    private function uploadCacheKey(string $uploadId): string
    {
        if (! Str::isUuid($uploadId)) {
            ApiResponse::throwError('UPLOAD_SESSION_NOT_FOUND', 'Sesi upload tidak ditemukan.', 404);
        }

        return 'assignment-upload:'.hash('sha256', $uploadId);
    }
}
