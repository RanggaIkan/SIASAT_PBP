<?php

use App\Http\Controllers\Api\Admin\AuditLogController;
use App\Http\Controllers\Api\Admin\BillingSettingsController;
use App\Http\Controllers\Api\Student\BillingController;
use App\Http\Controllers\Api\Admin\FacultyController;
use App\Http\Controllers\Api\Admin\CourseClassController;
use App\Http\Controllers\Api\Admin\CourseController;
use App\Http\Controllers\Api\Admin\LecturerController;
use App\Http\Controllers\Api\Admin\MonitoringController;
use App\Http\Controllers\Api\Admin\SemesterController;
use App\Http\Controllers\Api\Admin\StudentController;
use App\Http\Controllers\Api\Admin\StudyProgramController;
use App\Http\Controllers\Api\AuthController;
use App\Http\Controllers\Api\AccountPasswordController;
use App\Http\Controllers\Api\AssignmentSubmissionFileController;
use App\Http\Controllers\Api\Lecturer\AttendanceController;
use App\Http\Controllers\Api\Lecturer\AssignmentController as LecturerAssignmentController;
use App\Http\Controllers\Api\Lecturer\ClassSessionController;
use App\Http\Controllers\Api\Lecturer\SessionMaterialUploadController;
use App\Http\Controllers\Api\Lecturer\AssignmentAttachmentUploadController;
use App\Http\Controllers\Api\Lecturer\GradeController;
use App\Http\Controllers\Api\Lecturer\LecturerClassController;
use App\Http\Controllers\Api\Student\CatalogController;
use App\Http\Controllers\Api\Student\ScheduleController;
use App\Http\Controllers\Api\Student\StudentSessionAttendanceController;
use App\Http\Controllers\Api\Student\StudentProfilePhotoController;
use App\Http\Controllers\Api\Student\StudentProfileController;
use App\Http\Controllers\Api\Lecturer\LecturerProfileController;
use App\Http\Controllers\Api\Student\StudentTranscriptController;
use App\Http\Controllers\Api\Student\StudyPlanController;
use App\Http\Controllers\Api\Student\AssignmentController as StudentAssignmentController;
use App\Support\ApiResponse;
use Illuminate\Cache\RateLimiting\Limit;
use Illuminate\Http\Request;
use Illuminate\Support\Facades\RateLimiter;
use Illuminate\Support\Facades\Route;

RateLimiter::for('login', function (Request $request) {
    $username = strtolower(trim((string) $request->input('username', '')));

    return Limit::perMinute(5)
        ->by($username.'|'.$request->ip())
        ->response(function (Request $request, array $headers) {
            return ApiResponse::error(
                'TOO_MANY_REQUESTS',
                'Terlalu banyak percobaan login. Silakan coba lagi dalam 1 menit.',
                429
            )->withHeaders($headers);
        });
});

Route::prefix('auth')->group(function () {
    Route::post('/login', [AuthController::class, 'login'])->middleware('throttle:login');

    Route::middleware(['auth:sanctum', 'active'])->group(function () {
        Route::post('/logout', [AuthController::class, 'logout']);
        Route::get('/me', [AuthController::class, 'me']);
    });
});

Route::middleware(['auth:sanctum', 'active'])->group(function () {
    Route::prefix('admin')->middleware('role:admin')->group(function () {
        Route::get('/billing-settings', [BillingSettingsController::class, 'show']);
        Route::put('/billing-settings', [BillingSettingsController::class, 'update']);
        Route::get('/faculties', [FacultyController::class, 'index']);
        Route::post('/faculties', [FacultyController::class, 'store']);
        Route::put('/faculties/{facultyId}', [FacultyController::class, 'update']);
        Route::delete('/faculties/{facultyId}', [FacultyController::class, 'destroy']);

        Route::get('/study-programs', [StudyProgramController::class, 'index']);
        Route::post('/study-programs', [StudyProgramController::class, 'store']);
        Route::put('/study-programs/{programId}', [StudyProgramController::class, 'update']);
        Route::delete('/study-programs/{programId}', [StudyProgramController::class, 'destroy']);

        Route::get('/students', [StudentController::class, 'index']);
        Route::post('/students', [StudentController::class, 'store']);
        Route::put('/students/{studentId}', [StudentController::class, 'update']);
        Route::delete('/students/{studentId}', [StudentController::class, 'destroy']);

        Route::get('/lecturers', [LecturerController::class, 'index']);
        Route::post('/lecturers', [LecturerController::class, 'store']);
        Route::put('/lecturers/{lecturerId}', [LecturerController::class, 'update']);
        Route::delete('/lecturers/{lecturerId}', [LecturerController::class, 'destroy']);

        Route::get('/courses', [CourseController::class, 'index']);
        Route::post('/courses', [CourseController::class, 'store']);
        Route::put('/courses/{courseId}', [CourseController::class, 'update']);
        Route::delete('/courses/{courseId}', [CourseController::class, 'destroy']);

        Route::get('/semesters', [SemesterController::class, 'index']);
        Route::post('/semesters', [SemesterController::class, 'store']);
        Route::put('/semesters/{semesterId}', [SemesterController::class, 'update']);
        Route::delete('/semesters/{semesterId}', [SemesterController::class, 'destroy']);

        Route::get('/classes', [CourseClassController::class, 'index']);
        Route::post('/classes', [CourseClassController::class, 'store']);
        Route::put('/classes/{classId}', [CourseClassController::class, 'update']);
        Route::delete('/classes/{classId}', [CourseClassController::class, 'destroy']);

        Route::get('/classes/{classId}/participants', [MonitoringController::class, 'participants']);
        Route::get('/classes/{classId}/sessions', [MonitoringController::class, 'sessions']);
        Route::get('/sessions/{sessionId}/attendances', [MonitoringController::class, 'sessionAttendances']);
        Route::get('/students/{studentId}/transcript', [MonitoringController::class, 'studentTranscript']);

        Route::get('/audit-logs', [AuditLogController::class, 'index']);
    });

    Route::prefix('student')->middleware('role:student')->group(function () {
        Route::get('/semester-registration', [BillingController::class, 'registration']);
        Route::post('/semester-registration', [BillingController::class, 'registerSemester']);
        Route::get('/invoices', [BillingController::class, 'index']);
        Route::post('/invoices/{invoiceId}/payments', [BillingController::class, 'pay']);
        Route::post('/payments/{orderId}/verify', [BillingController::class, 'verifyPayment']);
        Route::post('/payments/{orderId}/resume', [BillingController::class, 'resumePayment']);
        Route::get('/profile', [StudentProfileController::class, 'show']);
        Route::put('/profile', [StudentProfileController::class, 'update']);
        Route::put('/profile/password', [AccountPasswordController::class, 'update']);
        Route::post('/profile/photo', [StudentProfilePhotoController::class, 'store']);
        Route::get('/assignments', [StudentAssignmentController::class, 'index']);
        Route::put('/assignments/{assignmentId}/submission', [StudentAssignmentController::class, 'submit']);
        Route::post('/assignments/{assignmentId}/submission-uploads', [StudentAssignmentController::class, 'beginUpload'])->middleware('throttle:10,1');
        Route::put('/submission-uploads/{uploadId}', [StudentAssignmentController::class, 'uploadChunk'])->middleware('throttle:150,1');
        Route::delete('/submission-uploads/{uploadId}', [StudentAssignmentController::class, 'abortUpload'])->middleware('throttle:10,1');
        Route::post('/assignment-file-drafts/{draftId}/confirm', [StudentAssignmentController::class, 'confirmDraft']);
        Route::delete('/assignment-file-drafts/{draftId}', [StudentAssignmentController::class, 'discardDraft']);
        Route::post('/assignment-file-drafts/{draftId}/file-link', [AssignmentSubmissionFileController::class, 'draftLink'])->middleware('throttle:20,1');
        Route::post('/assignment-submissions/{submissionId}/file-link', [AssignmentSubmissionFileController::class, 'studentLink'])->middleware('throttle:20,1');
        Route::post('/assignments/{assignmentId}/attachment-file-link', [AssignmentSubmissionFileController::class, 'studentAssignmentAttachmentLink'])->middleware('throttle:20,1');
        Route::post('/sessions/{sessionId}/material-file-link', [AssignmentSubmissionFileController::class, 'studentSessionMaterialLink'])->middleware('throttle:20,1');
        Route::get('/semesters', [CatalogController::class, 'semesters']);
        Route::get('/classes', [CatalogController::class, 'classes']);

        Route::get('/study-plan', [StudyPlanController::class, 'show']);
        Route::put('/study-plan/draft', [StudyPlanController::class, 'saveDraft']);
        Route::post('/study-plan/confirm', [StudyPlanController::class, 'confirm']);

        Route::get('/schedule', [ScheduleController::class, 'index']);

        Route::get('/classes/{classId}/classmates', [StudentSessionAttendanceController::class, 'classmates']);
        Route::get('/classes/{classId}/sessions', [StudentSessionAttendanceController::class, 'sessions']);
        Route::post('/sessions/{sessionId}/attendances', [StudentSessionAttendanceController::class, 'store']);
        Route::get('/transcript', [StudentTranscriptController::class, 'index']);
    });

    Route::prefix('lecturer')->middleware('role:lecturer')->group(function () {
        Route::get('/profile', [LecturerProfileController::class, 'show']);
        Route::put('/profile', [LecturerProfileController::class, 'update']);
        Route::put('/profile/password', [AccountPasswordController::class, 'update']);
        Route::get('/classes', [LecturerClassController::class, 'index']);
        Route::get('/classes/{classId}/participants', [LecturerClassController::class, 'participants']);
        Route::get('/classes/{classId}/assignments', [LecturerAssignmentController::class, 'lecturerIndex']);
        Route::post('/classes/{classId}/assignments', [LecturerAssignmentController::class, 'store']);
        Route::put('/assignments/{assignmentId}', [LecturerAssignmentController::class, 'update']);
        Route::delete('/assignments/{assignmentId}', [LecturerAssignmentController::class, 'destroy']);
        Route::put('/assignment-submissions/{submissionId}/grade', [LecturerAssignmentController::class, 'grade']);
        Route::post('/assignment-submissions/{submissionId}/file-link', [AssignmentSubmissionFileController::class, 'lecturerLink'])->middleware('throttle:20,1');
        Route::post('/assignments/{assignmentId}/attachment-file-link', [AssignmentSubmissionFileController::class, 'lecturerAssignmentAttachmentLink'])->middleware('throttle:20,1');
        Route::post('/assignments/{assignmentId}/attachment-uploads', [AssignmentAttachmentUploadController::class, 'begin'])->middleware('throttle:10,1');
        Route::put('/assignment-attachment-uploads/{uploadId}', [AssignmentAttachmentUploadController::class, 'uploadChunk'])->middleware('throttle:150,1');
        Route::delete('/assignment-attachment-uploads/{uploadId}', [AssignmentAttachmentUploadController::class, 'abort'])->middleware('throttle:10,1');
        Route::delete('/assignments/{assignmentId}/attachment', [AssignmentAttachmentUploadController::class, 'remove']);
        Route::post('/sessions/{sessionId}/material-file-link', [AssignmentSubmissionFileController::class, 'lecturerSessionMaterialLink'])->middleware('throttle:20,1');
        Route::post('/sessions/{sessionId}/material-uploads', [SessionMaterialUploadController::class, 'begin'])->middleware('throttle:10,1');
        Route::put('/session-material-uploads/{uploadId}', [SessionMaterialUploadController::class, 'uploadChunk'])->middleware('throttle:150,1');
        Route::delete('/session-material-uploads/{uploadId}', [SessionMaterialUploadController::class, 'abort'])->middleware('throttle:10,1');

        Route::get('/classes/{classId}/sessions', [ClassSessionController::class, 'index']);
        Route::post('/classes/{classId}/sessions', [ClassSessionController::class, 'store']);
        Route::put('/sessions/{sessionId}', [ClassSessionController::class, 'update']);
        Route::delete('/sessions/{sessionId}', [ClassSessionController::class, 'destroy']);

        Route::patch('/sessions/{sessionId}/attendance-status', [AttendanceController::class, 'updateStatus']);
        Route::get('/sessions/{sessionId}/attendances', [AttendanceController::class, 'index']);
        Route::put('/sessions/{sessionId}/attendances/{studentId}', [AttendanceController::class, 'updateStudent']);

        Route::get('/classes/{classId}/grades', [GradeController::class, 'index']);
        Route::put('/classes/{classId}/grading-setup', [GradeController::class, 'updateSetup']);
        Route::put('/classes/{classId}/grades', [GradeController::class, 'update']);
        Route::post('/classes/{classId}/grades/publish', [GradeController::class, 'publish']);
    });
});

Route::get('/assignment-file-links/{token}', [AssignmentSubmissionFileController::class, 'stream'])
    ->middleware('throttle:90,1');
