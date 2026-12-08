<?php

namespace App\Http\Controllers\Api;

use App\Http\Controllers\Controller;
use App\Models\ClassSession;
use App\Models\AssignmentFileDraft;
use App\Models\User;
use App\Services\AssignmentService;
use App\Services\GoogleDriveStorageService;
use App\Support\ApiResponse;
use Illuminate\Http\JsonResponse;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\Cache;
use Illuminate\Support\Facades\Gate;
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

    public function studentSessionMaterialLink(Request $request, int $sessionId): JsonResponse
    {
        return $this->createSessionMaterialLink($request, $sessionId, 'student');
    }

    public function lecturerSessionMaterialLink(Request $request, int $sessionId): JsonResponse
    {
        return $this->createSessionMaterialLink($request, $sessionId, 'lecturer');
    }

    public function studentAssignmentAttachmentLink(Request $request, int $assignmentId): JsonResponse
    {
        return $this->createAssignmentAttachmentLink($request, $assignmentId, 'student');
    }

    public function lecturerAssignmentAttachmentLink(Request $request, int $assignmentId): JsonResponse
    {
        return $this->createAssignmentAttachmentLink($request, $assignmentId, 'lecturer');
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
        if (isset($state['class_session_id'])) {
            $session = ClassSession::query()->with('courseClass')->findOrFail($state['class_session_id']);
            $ability = $state['role'] === 'student' ? 'viewAsStudent' : 'manage';
            if (Gate::forUser($user)->inspect($ability, $session)->denied()) {
                ApiResponse::throwError('FORBIDDEN_CLASS_ACCESS', 'Akses materi pertemuan ditolak.', 403);
            }
            $fileId = $session->material_storage_file_id;
            $fileMimeType = $session->material_file_mime_type;
            $fileName = $session->material_file_name;
        } elseif (isset($state['assignment_id'])) {
            $assignment = $this->assignmentService->assignmentAttachmentFor($user, (int) $state['assignment_id']);
            $fileId = $assignment->attachment_storage_file_id;
            $fileMimeType = $assignment->attachment_file_mime_type;
            $fileName = $assignment->attachment_file_name;
        } else {
            $submission = isset($state['draft_id'])
                ? $this->studentDraft($user, $state['draft_id'])
                : $this->assignmentService->submissionFileFor($user, (int) $state['submission_id']);
            $fileId = $submission->storage_file_id;
            $fileMimeType = $submission->file_mime_type;
            $fileName = $submission->file_name;
        }
        if (! $fileId) {
            ApiResponse::throwError('FILE_NOT_FOUND', 'Berkas tidak ditemukan.', 404);
        }

        $range = $request->header('Range');
        if ($range && (! preg_match('/^bytes=\d*-\d*$/', $range) || $range === 'bytes=-')) {
            ApiResponse::throwError('FILE_RANGE_INVALID', 'Rentang unduh tidak valid.', 416);
        }
        try {
            $upstream = $this->drive->stream($fileId, $range);
        } catch (\Throwable $exception) {
            report($exception);
            ApiResponse::throwError('FILE_UNAVAILABLE', 'Berkas tidak dapat dibuka saat ini.', 502);
        }
        if (! in_array($upstream->status(), [200, 206], true)) {
            ApiResponse::throwError('FILE_UNAVAILABLE', 'Berkas tidak dapat dibuka saat ini.', 502);
        }

        $contentType = $fileMimeType ?: 'application/octet-stream';
        $disposition = HeaderUtils::makeDisposition(
            $state['download'] ? 'attachment' : 'inline',
            $fileName ?: 'berkas'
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

    private function createSessionMaterialLink(Request $request, int $sessionId, string $role): JsonResponse
    {
        $session = ClassSession::query()->with('courseClass')->findOrFail($sessionId);
        $ability = $role === 'student' ? 'viewAsStudent' : 'manage';
        if (Gate::forUser($request->user())->inspect($ability, $session)->denied()) {
            ApiResponse::throwError('FORBIDDEN_CLASS_ACCESS', 'Akses materi pertemuan ditolak.', 403);
        }
        if (! $session->material_storage_file_id) {
            ApiResponse::throwError('FILE_NOT_FOUND', 'Berkas materi tidak ditemukan.', 404);
        }

        return $this->issueLink($request, $role, ['class_session_id' => $session->id]);
    }

    private function createAssignmentAttachmentLink(Request $request, int $assignmentId, string $role): JsonResponse
    {
        $assignment = $this->assignmentService->assignmentAttachmentFor($request->user(), $assignmentId);
        if (! $assignment->attachment_storage_file_id) {
            ApiResponse::throwError('FILE_NOT_FOUND', 'Lampiran tugas tidak ditemukan.', 404);
        }

        return $this->issueLink($request, $role, ['assignment_id' => $assignment->id]);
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
