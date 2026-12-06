<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\User;
use App\Models\AssignmentFileDraft;
use App\Services\AssignmentService;
use App\Services\GoogleDriveStorageService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Str;
use Symfony\Component\HttpFoundation\HeaderUtils;
use Symfony\Component\HttpFoundation\StreamedResponse;

class AssignmentSubmissionFileController extends Controller
{
    public function __construct(
        private readonly AssignmentService $assignmentService,
        private readonly GoogleDriveStorageService $drive,
    ) {}

    public function studentLink(Request $request, int $submissionId): JsonResponse
    {
        return $this->createLink($request, $submissionId, 'student');
    }

    private function studentDraft(User $user, int $id): AssignmentFileDraft
    {
        $draft = AssignmentFileDraft::where('student_id', $user->student?->id)->findOrFail($id);
        $this->assignmentService->assertStudentCanSubmit($user, $draft->assignment_id);
        return $draft;
    }

    public function draftLink(Request $request, int $draftId): JsonResponse
    {
        $draft = $this->studentDraft($request->user(), $draftId);
        return $this->issueLink($request, 'student', ['draft_id' => $draft->id]);
    }

    public function lecturerLink(Request $request, int $submissionId): JsonResponse
    {
        return $this->createLink($request, $submissionId, 'lecturer');
    }

    public function stream(Request $request, string $token): StreamedResponse
    {
        $key = 'assignment-file-link:'.hash('sha256', $token);
        $state = Cache::get($key);
        if (! is_array($state)) {
            ApiResponse::throwError('FILE_LINK_EXPIRED', 'Link berkas sudah kedaluwarsa.', 403);
        }

        $user = User::query()->whereKey($state['user_id'])->where('is_active', true)->first();
        if (! $user || $user->role !== $state['role']) {
            ApiResponse::throwError('FORBIDDEN_ROLE', 'Akses berkas sudah tidak berlaku.', 403);
        }
        $submission = isset($state['draft_id'])
            ? $this->studentDraft($user, $state['draft_id'])
            : $this->assignmentService->submissionFileFor($user, (int) $state['submission_id']);
        if (! $submission->storage_file_id) {
            ApiResponse::throwError('FILE_NOT_FOUND', 'Berkas tugas tidak ditemukan.', 404);
        }

        $range = $request->header('Range');
        if ($range && (! preg_match('/^bytes=\d*-\d*$/', $range) || $range === 'bytes=-')) {
            ApiResponse::throwError('FILE_RANGE_INVALID', 'Rentang unduh tidak valid.', 416);
        }
        try {
            $upstream = $this->drive->stream($submission->storage_file_id, $range);
        } catch (\Throwable $exception) {
            report($exception);
            ApiResponse::throwError('FILE_UNAVAILABLE', 'Berkas tugas tidak dapat dibuka saat ini.', 502);
        }
        if (! in_array($upstream->status(), [200, 206], true)) {
            ApiResponse::throwError('FILE_UNAVAILABLE', 'Berkas tugas tidak dapat dibuka saat ini.', 502);
        }

        $contentType = $submission->file_mime_type ?: 'application/octet-stream';
        $disposition = HeaderUtils::makeDisposition(
            $state['download'] ? 'attachment' : 'inline',
            $submission->file_name ?: 'berkas-tugas'
        );
        $headers = [
            'Content-Type' => $contentType,
            'Content-Disposition' => $disposition,
            'X-Content-Type-Options' => 'nosniff',
            'Cache-Control' => 'private, no-store, max-age=0',
            'Referrer-Policy' => 'no-referrer',
            'Accept-Ranges' => 'bytes',
        ];
        foreach (['Content-Length', 'Content-Range'] as $header) {
            if ($value = $upstream->header($header)) $headers[$header] = $value;
        }

        return response()->stream(function () use ($upstream): void {
            $resource = $upstream->resource();
            while (! feof($resource)) {
                $chunk = fread($resource, 1_048_576);
                if ($chunk === false || $chunk === '') break;
                echo $chunk;
                flush();
            }
            if (is_resource($resource)) fclose($resource);
        }, $upstream->status(), $headers);
    }

    private function createLink(Request $request, int $submissionId, string $role): JsonResponse
    {
        $submission = $this->assignmentService->submissionFileFor($request->user(), $submissionId);
        if (! $submission->storage_file_id) {
            ApiResponse::throwError('FILE_NOT_FOUND', 'Berkas tugas tidak ditemukan.', 404);
        }

        return $this->issueLink($request, $role, ['submission_id' => $submission->id]);
    }

    private function issueLink(Request $request, string $role, array $target): JsonResponse
    {
        $token = Str::random(64);
        Cache::put('assignment-file-link:'.hash('sha256', $token), [
            'user_id' => $request->user()->id,
            'role' => $role,
            ...$target,
            'download' => $request->boolean('download'),
        ], now()->addMinutes(30));

        return ApiResponse::success([
            'url' => '/api/assignment-file-links/'.$token,
            'expires_in' => 1800,
        ], 'Link berkas siap dibuka.');
    }
}
