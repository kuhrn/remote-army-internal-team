<?php

namespace App\Mail;

use Illuminate\Mail\Mailable;
use Illuminate\Mail\Mailables\Content;
use Illuminate\Mail\Mailables\Envelope;

class OutgoingEmailTest extends Mailable
{
    public function envelope(): Envelope
    {
        return new Envelope(subject: 'Remote Army PH — Email settings test');
    }

    public function content(): Content
    {
        return new Content(view: 'emails.settings-test');
    }
}
