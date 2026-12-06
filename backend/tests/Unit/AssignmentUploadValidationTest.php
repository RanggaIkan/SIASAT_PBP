<?php

namespace Tests\Unit;

use App\Services\AssignmentUploadPolicy;
use App\Http\Requests\Student\SubmitAssignmentRequest;
use Illuminate\Http\UploadedFile;
use Illuminate\Http\Exceptions\HttpResponseException;
use Illuminate\Support\Facades\Validator;
use Tests\TestCase;

class AssignmentUploadValidationTest extends TestCase
{
    public function test_per_type_upload_limits_are_enforced(): void
    {
        $policy = new AssignmentUploadPolicy;
        $policy->metadata('laporan.pdf', 'application/pdf', 52_428_800);
        $policy->metadata('presentasi.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 52_428_800);
        $policy->metadata('diagram.png', 'image/png', 20_971_520);
        $policy->metadata('demo.mp4', 'video/mp4', 524_288_000);

        foreach ([
            ['laporan.pdf', 'application/pdf', 52_428_801],
            ['diagram.png', 'image/png', 20_971_521],
            ['demo.mp4', 'video/mp4', 524_288_001],
        ] as [$name, $mime, $size]) {
            try {
                $policy->metadata($name, $mime, $size);
                $this->fail("{$name} exceeded its limit without rejection.");
            } catch (HttpResponseException) {
                $this->assertTrue(true);
            }
        }
    }

    public function test_pdf_with_active_javascript_action_is_rejected(): void
    {
        $file = UploadedFile::fake()->createWithContent(
            'tugas.pdf',
            "%PDF-1.7\n1 0 obj << /Type /Catalog /OpenAction << /S /JavaScript /JS (app.alert(1)) >> >>\n%%EOF"
        );

        try {
            (new AssignmentUploadPolicy)->verify($file->getRealPath(), 'tugas.pdf', 'application/pdf');
            $this->fail('PDF with an active JavaScript action was accepted.');
        } catch (HttpResponseException) {
            $this->assertTrue(true);
        }
    }

    public function test_script_disguised_as_an_image_is_rejected(): void
    {
        $file = UploadedFile::fake()->createWithContent('tugas.png', '<?php echo "not an image";');

        try {
            (new AssignmentUploadPolicy)->verify($file->getRealPath(), 'tugas.png', 'image/png');
            $this->fail('A script disguised as an image was accepted.');
        } catch (HttpResponseException) {
            $this->assertTrue(true);
        }
    }

    public function test_external_http_and_https_links_are_allowed(): void
    {
        foreach (['https://example.org/project/123', 'http://files.example.net/submit?id=4'] as $url) {
            $validator = Validator::make(['drive_url' => $url], (new SubmitAssignmentRequest)->rules());
            $this->assertFalse($validator->fails(), $url);
        }
    }
}
