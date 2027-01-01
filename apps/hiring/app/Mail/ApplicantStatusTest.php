<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

class ApplicantStatusTest extends Mailable
{
    public function __construct(public array $preview)
    {
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: '[TEST] '.$this->preview['subject']);
    }

    public function content(): Content
    {
        return new Content(view: 'emails.status-test', text: 'emails.status-test-text');
    }
}
