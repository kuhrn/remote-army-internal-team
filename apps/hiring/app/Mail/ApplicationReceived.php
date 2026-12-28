<?php

namespace App\Mail;

use App\Models\Applicant;
use Illuminate\Bus\Queueable;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;
use Illuminate\Queue\SerializesModels;

class ApplicationReceived extends Mailable
{
    use Queueable, SerializesModels;

    public function __construct(public Applicant $applicant)
    {
    }

    public function envelope(): Envelope
    {
        return new Envelope(
            subject: 'Remote Army PH Application Received',
        );
    }

    public function content(): Content
    {
        return new Content(
            markdown: 'emails.application-received', // the template uses Laravel's mail:: blocks, which view: can't load
        );
    }

    public function attachments(): array
    {
        return [];
    }
}
