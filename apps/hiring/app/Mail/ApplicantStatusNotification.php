<?php

namespace App\Mail;

use App\Models\ApplicantStatusChange;
use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

class ApplicantStatusNotification extends Mailable
{
    public function __construct(public ApplicantStatusChange $change)
    {
    }

    public function envelope(): Envelope
    {
        return new Envelope(subject: $this->change->subject);
    }

    public function content(): Content
    {
        return new Content(view: 'emails.applicant-status', text: 'emails.applicant-status-text');
    }
}
