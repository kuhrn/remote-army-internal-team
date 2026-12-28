<?php

return [
    // Question order and wording transcribed from the supplied Remote Army form screenshots.
    'fields' => [
        'full_name' => ['label' => 'Full Name', 'type' => 'text', 'required' => true, 'max' => 120, 'autocomplete' => 'name'],
        'email' => ['label' => 'Email', 'type' => 'email', 'required' => true, 'max' => 160, 'autocomplete' => 'email'],
        'mobile_number' => ['label' => 'WhatsApp Number', 'type' => 'tel', 'required' => true, 'max' => 40, 'autocomplete' => 'tel'],
        'desired_position' => ['label' => 'What is your ideal job role from this list below?', 'type' => 'select', 'required' => true, 'options' => 'positions'],
        'work_experience' => ['label' => 'What is your general work experience? What experience have you had as a Virtual Assistant?', 'type' => 'textarea', 'required' => true, 'max' => 10000],
        'area_of_expertise' => ['label' => 'What are your top 1-3 fields of expertise?', 'type' => 'textarea', 'required' => true, 'max' => 2000],
        'job_preferences' => ['label' => 'What kind of job are you looking for? Any specific industry? Any specific position?', 'type' => 'textarea', 'required' => true, 'max' => 5000],
        'weekly_availability' => ['label' => 'How many hours are you available to work per week?', 'type' => 'radio', 'required' => true, 'options' => 'weekly_availability'],
        'expected_hourly_rate' => ['label' => 'What hourly rate are you expecting?', 'type' => 'text', 'required' => true, 'max' => 120, 'help' => 'Include the currency with your hourly rate.'],
        'current_employment' => ['label' => 'Do you currently have a job? If so, what is your position there and how many hours per week do you work?', 'type' => 'textarea', 'required' => true, 'max' => 5000],
        'internet_speed' => ['label' => 'Internet Speed', 'type' => 'file', 'required' => true, 'help' => 'Please upload a screenshot of your Internet speed.', 'accept' => '.png,.jpg,.jpeg,.webp,.gif,.bmp', 'formats' => 'PNG, JPG, WebP, GIF or BMP', 'mimes' => 'png,jpg,jpeg,webp,gif,bmp'],
        'resume' => ['label' => 'Please Upload your Resume', 'type' => 'file', 'required' => true, 'help' => 'Upload your resume / CV in a PDF format.', 'accept' => '.pdf', 'formats' => 'PDF', 'mimes' => 'pdf'],
        'portfolio' => ['label' => 'Portfolio', 'type' => 'file', 'required' => false, 'help' => 'Upload your Portfolio, if applicable: (For social media managers and graphic designers)', 'accept' => '.pdf,.png,.jpg,.jpeg,.webp,.gif,.zip,.docx,.pptx', 'formats' => 'PDF, PNG, JPG, WebP, GIF, ZIP, Word or PowerPoint', 'mimes' => 'pdf,png,jpg,jpeg,webp,gif,zip,docx,pptx'],
        'intro_video_url' => ['label' => '2-Minute Video (Google Drive link)', 'type' => 'url', 'required' => true, 'max' => 2048, 'hosts' => ['drive.google.com', 'docs.google.com'], 'placeholder' => 'https://drive.google.com/file/d/...', 'help' => 'Upload your 2-minute video to your Google Drive, then paste the link here. Please set the link to "Anyone with the link can view" so our reviewers can open it right away.'],
        'software_tools' => ['label' => 'What software/tools are you familiar?', 'type' => 'textarea', 'required' => true, 'max' => 10000, 'help' => "This could be CRM’s, Lead Gen tools, Graphic Design software, auto-dialers, etc. Please state as much as you can"],
        'happiest_memory' => ['label' => 'Kindly describe in 2 sentences the happiest memory of your life and what did you learn from it?', 'type' => 'textarea', 'required' => true, 'max' => 5000],
    ],
];
