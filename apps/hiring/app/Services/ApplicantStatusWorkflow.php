<?php

namespace App\Services;

use App\Enums\ActivityEvent;
use App\Models\ApplicantStatusDefinition;
use App\Mail\ApplicantStatusNotification;
use App\Models\Applicant;
use App\Models\ApplicantStatusChange;
use App\Models\User;
use Illuminate\Support\Facades\DB;
use Illuminate\Support\Facades\Gate;
use Illuminate\Support\Facades\Log;
use Illuminate\Support\Facades\Mail;
use Illuminate\Validation\ValidationException;
use Throwable;

class ApplicantStatusWorkflow
{
    public function __construct(private ActivityLogger $logger)
    {
    }

    public function mailReady(): bool
    {
        $mailer = config('mail.default');
        $transport = config("mail.mailers.{$mailer}.transport");
        if (! in_array($transport, ['smtp', 'ses', 'postmark', 'resend', 'mailgun', 'sendmail'], true)) {
            return false;
        }
        $sender = config('mail.from.address');
        return is_string($sender) && filter_var($sender, FILTER_VALIDATE_EMAIL)
            && ! str_ends_with($sender, '@example.com')
            && ($transport !== 'smtp' || filled(config("mail.mailers.{$mailer}.host")));
    }

    public function confirm(User $actor, Applicant $applicant, array $intent, string $token): ApplicantStatusChange
    {
        $change = DB::transaction(function () use ($actor, $applicant, $intent, $token) {
            $locked = Applicant::query()->lockForUpdate()->findOrFail($applicant->id);
            $actor = User::query()->findOrFail($actor->id);
            Gate::forUser($actor)->authorize('update', $locked);
            $existing = ApplicantStatusChange::where('confirmation_key', hash('sha256', $token))->first();
            if ($existing) {
                return $existing;
            }
            $definition = ApplicantStatusDefinition::where('key', $intent['status'])->lockForUpdate()->first();
            if (! $definition || ! $definition->enabled) {
                throw ValidationException::withMessages(['status' => 'This status was disabled after the preview. Choose an enabled status.']);
            }
            if ($locked->status !== $intent['from'] || $locked->email !== $intent['recipient'] || $locked->full_name !== $intent['name']) {
                throw ValidationException::withMessages(['status' => 'The applicant changed after this preview. Please review the latest information and confirm again.']);
            }
            if ($locked->status === $intent['status'] && $locked->statusChanges()->where('to_status', $intent['status'])->exists()) {
                throw ValidationException::withMessages(['status' => 'This status has already been confirmed. Use the existing email record to retry a pending or failed message.']);
            }
            $change = $locked->statusChanges()->create([
                'user_id' => $actor->id, 'actor_name' => $actor->name,
                'confirmation_key' => hash('sha256', $token), 'from_status' => $locked->status,
                'to_status' => $intent['status'], 'recipient' => $intent['recipient'],
                'subject' => $intent['subject'], 'message' => $intent['message'],
                'presentation' => $intent['presentation'] ?? [
                    'label' => \App\Enums\ApplicantStatus::labels()[$intent['status']] ?? $intent['status'],
                    'tone' => 'olive', 'heading' => 'Remote Army PH', 'footer' => '',
                ],
            ]);
            $locked->update(['status' => $intent['status']]);
            $this->logger->log(ActivityEvent::APPLICANT_STATUS_CHANGED, $actor, $locked,
                'Confirmed applicant status and notification.', ['from' => $change->from_status, 'to' => $change->to_status, 'notification_id' => $change->id,
                    'message_edited' => (bool) ($intent['message_edited'] ?? false)]);
            return $change;
        });
        // The status and outgoing message are committed together before contacting mail.
        if ($change->wasRecentlyCreated) {
            $this->send($change, $actor);
        }
        return $change->refresh();
    }

    public function send(ApplicantStatusChange $change, User $actor): void
    {
        if (! $this->mailReady()) {
            return;
        }
        $applicant = $change->applicant;
        Gate::forUser($actor->fresh())->authorize('update', $applicant);
        if ($applicant->email !== $change->recipient || $applicant->status !== $change->to_status) {
            throw ValidationException::withMessages(['status' => 'The recipient or status has changed. Review the applicant before sending another message.']);
        }
        // Claim this email once, including when a confirmation is double-clicked.
        $claimed = ApplicantStatusChange::whereKey($change->id)
            ->where(fn ($q) => $q->whereIn('delivery_status', ['pending', 'failed'])->orWhere(fn ($q) => $q->where('delivery_status', 'sending')
                ->where('updated_at', '<', now()->subMinutes(ApplicantStatusChange::STUCK_AFTER_MINUTES)))) // cut off mid-send
            ->update(['delivery_status' => 'sending', 'attempts' => DB::raw('attempts + 1'), 'updated_at' => now()]);
        if (! $claimed) {
            return;
        }
        try {
            Mail::to($change->recipient)->send(new ApplicantStatusNotification($change));
        } catch (Throwable $exception) {
            $change->forceFill(['delivery_status' => 'failed'])->save();
            Log::warning('Applicant status email failed.', ['notification_id' => $change->id, 'exception' => get_class($exception)]);
            $this->logger->log(ActivityEvent::APPLICANT_EMAIL_FAILED, $actor, $applicant,
                'Status email could not be sent.', ['notification_id' => $change->id]);
            return;
        }
        $change->forceFill(['delivery_status' => 'sent', 'sent_at' => now()])->save();
        $this->logger->log(ActivityEvent::APPLICANT_EMAIL_SENT, $actor, $applicant,
            'Status email accepted by mail service.', ['notification_id' => $change->id, 'status' => $change->to_status]);
    }
}
