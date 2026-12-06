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
        $formats = [
            ['laporan.pdf', 'application/pdf', 52_428_800],
            ['laporan.doc', 'application/msword', 52_428_800],
            ['laporan.docx', 'application/vnd.openxmlformats-officedocument.wordprocessingml.document', 52_428_800],
            ['presentasi.ppt', 'application/vnd.ms-powerpoint', 52_428_800],
            ['presentasi.pptx', 'application/vnd.openxmlformats-officedocument.presentationml.presentation', 52_428_800],
            ['foto.jpg', 'image/jpeg', 20_971_520],
            ['foto.jpeg', 'image/jpeg', 20_971_520],
            ['diagram.png', 'image/png', 20_971_520],
            ['animasi.webp', 'image/webp', 20_971_520],
            ['demo.mp4', 'video/mp4', 524_288_000],
        ];

        foreach ($formats as [$name, $mime, $limit]) {
            $this->assertSame($limit, $policy->metadata($name, $mime, $limit)['size']);
            try {
                $policy->metadata($name, $mime, $limit + 1);
                $this->fail("{$name} exceeded its limit without rejection.");
            } catch (HttpResponseException) {
                $this->assertTrue(true);
            }
        }
    }

    public function test_pdf_with_a_page_open_action_is_allowed(): void
    {
        $file = UploadedFile::fake()->createWithContent(
            'tugas.pdf',
            "%PDF-1.7\n1 0 obj << /Type /Catalog /OpenAction [2 0 R /Fit] >>\n%%EOF"
        );

        (new AssignmentUploadPolicy)->verify($file->getRealPath(), 'tugas.pdf', 'application/pdf');
        $this->assertTrue(true);
    }

    public function test_pdf_stream_content_is_not_mistaken_for_an_active_action(): void
    {
        $file = UploadedFile::fake()->createWithContent(
            'tugas.pdf',
            "%PDF-1.7\n1 0 obj << /Length 48 >>\nstream\ncompressed-data /JS (ordinary text)\nendstream\nendobj\n%%EOF"
        );

        (new AssignmentUploadPolicy)->verify($file->getRealPath(), 'tugas.pdf', 'application/pdf');
        $this->assertTrue(true);
    }

    public function test_compressed_pdf_object_stream_with_javascript_action_is_rejected(): void
    {
        $object = '<< /S /JavaScript /JS (app.alert(1)) >>';
        $stream = gzcompress($object);
        $file = UploadedFile::fake()->createWithContent(
            'tugas.pdf',
            "%PDF-1.7\n1 0 obj << /Type /ObjStm /Filter /FlateDecode /Length ".strlen($stream)." >>\nstream\n".$stream."\nendstream\nendobj\n%%EOF"
        );

        try {
            (new AssignmentUploadPolicy)->verify($file->getRealPath(), 'tugas.pdf', 'application/pdf');
            $this->fail('A compressed PDF JavaScript action was accepted.');
        } catch (HttpResponseException) {
            $this->assertTrue(true);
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
