<?php

return [
    'google' => [
        'client_id' => env('GOOGLE_DRIVE_CLIENT_ID'),
        'client_secret' => env('GOOGLE_DRIVE_CLIENT_SECRET'),
        'refresh_token' => env('GOOGLE_DRIVE_REFRESH_TOKEN'),
        'max_upload_kb' => 20480,
        'clamav_enabled' => env('ASSIGNMENT_CLAMSCAN_ENABLED', false),
        'clamav_binary' => env('ASSIGNMENT_CLAMSCAN_BINARY', 'clamscan'),
    ],
];
