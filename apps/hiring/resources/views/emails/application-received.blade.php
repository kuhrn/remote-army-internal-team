@component('mail::message')
# Application received

Hello {{ $applicant->full_name }},

Thank you for applying to Remote Army PH. We received your application successfully.

**Reference number:** {{ $applicant->reference_number }}

Our team will review applications and contact you if there are next steps. Submission of an application does not guarantee a job offer.

You can learn more about our hiring process at [{{ config('app.url') }}]({{ config('app.url') }}).

Thanks,<br>
Remote Army PH
@endcomponent
