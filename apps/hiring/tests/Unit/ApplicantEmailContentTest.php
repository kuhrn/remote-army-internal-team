<?php

namespace Tests\Unit;

use App\Services\ApplicantEmailContent;
use Tests\TestCase;

class ApplicantEmailContentTest extends TestCase
{
    public function test_a_message_becomes_real_paragraphs_and_stays_escaped(): void
    {
        $link = '[Academy](https://example.test/a)';
        $html = ApplicantEmailContent::paragraphs("Hi <b>Ana</b>,\r\n\r\nLine one\nLine two $link\n\n\nBye", [$link]);

        $this->assertSame(3, substr_count($html, '<p '));
        $this->assertStringContainsString('Hi &lt;b&gt;Ana&lt;/b&gt;,</p>', $html);
        $this->assertStringContainsString("Line one<br />\nLine two <a href=\"https://example.test/a\"", $html);
        $this->assertStringContainsString('[Academy](https://example.test/a)', ApplicantEmailContent::paragraphs($link)); // a link the template doesn't have stays text
    }

    public function test_the_inbox_line_skips_the_greeting(): void
    {
        $this->assertSame('See our Academy.', ApplicantEmailContent::preheader("Hi Ana,\n\nSee our [Academy](https://example.test/a)."));
        $this->assertSame('Hi Ana', ApplicantEmailContent::preheader('Hi Ana'));
    }
}
