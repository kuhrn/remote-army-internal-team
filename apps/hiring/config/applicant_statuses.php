<?php

return [
    ['key' => 'reviewing', 'label' => 'Under Review', 'tone' => 'amber', 'sort_order' => 10, 'enabled' => true, 'is_default' => true,
     'email_heading' => 'Application Under Review', 'email_footer' => '', 'subject_template' => 'Remote Army PH — Application Under Review',
     'message_template' => <<<'MESSAGE'
Hi {{applicant_name}},

Thank you for applying for the Virtual Assistant/Executive Assistant role with Remote Army. We truly appreciate the time you took to send in your application and are glad to have you in our pool of strong candidates.

Your application is currently under review by our Hiring Team. Because of the high number of applications we’re receiving, our response time may take a little longer than usual. Please rest assured that we’re carefully reviewing every application and will keep you updated on the status of yours.

While waiting, we’d also like to share a resource that could support you in building your skills and portfolio. Our [VA Academy](https://remotearmyph.com/va-academy/) is designed to guide both beginners and experienced professionals. It covers the basics of starting out as a VA, managing social media, running Facebook ads for beginners, and even moving into advanced strategies. Along with these videos, we provide resume, cover letter, and portfolio templates, access to community forums where you can exchange ideas with others, a job board with open opportunities, and free scheduled coaching sessions.

You can also check out our [LinkedIn](https://www.linkedin.com/company/remote-army-ph/) and visit the [Remote Army Website](https://remotearmyph.com/) to learn more about what we do.

Regardless of the outcome, thank you again for considering Remote Army and for giving us the chance to learn more about your skills and experience.

Warmest regards,

Remote Army
MESSAGE
    ],
    ['key' => 'declined', 'label' => 'Declined', 'tone' => 'red', 'sort_order' => 20, 'enabled' => true, 'is_default' => false,
     'email_heading' => 'Application Update', 'email_footer' => '', 'subject_template' => 'Remote Army PH — Application Update',
     'message_template' => <<<'MESSAGE'
Hi {{applicant_name}},

Thank you very much for the time and effort you invested in our application process. Your interest in Remote Army PH is truly appreciated. We were thoroughly impressed by your credentials and qualifications, and we're sincerely grateful that you considered to join our team.

However, after careful consideration, we have decided to move forward with other candidates and will not be moving to the next phase of your candidacy at this time.

We believe that a talent like yours could be a valuable addition to our team. Therefore, we would love to keep this channel open with you and will be keeping your resume on file should we have future opportunities that would be a better fit. We value your interest in our company and hope to have the opportunity to work with you in the future should suitable opportunities arise.

Once again, thank you for your interest in Remote Army PH. We wish you all the best in your future endeavors!
MESSAGE
    ],
    ['key' => 'interview_scheduled', 'label' => 'Interview Scheduled', 'tone' => 'blue', 'sort_order' => 30, 'enabled' => true, 'is_default' => false,
     'email_heading' => 'Interview Scheduled', 'email_footer' => '', 'subject_template' => 'Remote Army PH — Interview Scheduled',
     'message_template' => <<<'MESSAGE'
Hi, {{applicant_name}}!

We think you might be a good fit for one of our clients. Are you available tonight for an interview?

We'll discuss more about the job and see if it really is a good fit for you. If everything goes well, we'll send your info to our client. You'll then just have one more interview with us and the client. We want to move quickly so we can recommend you to our client if you pass this initial interview and hopefully get you a job ASAP 😉

Please let us know if you have any questions or concerns.
MESSAGE
    ],
    ['key' => 'hired', 'label' => 'Hired', 'tone' => 'olive', 'sort_order' => 40, 'enabled' => true, 'is_default' => false,
     'email_heading' => "Congratulations! You're In!", 'email_footer' => '', 'subject_template' => "Congratulations! You're In!",
     'message_template' => <<<'MESSAGE'
Hi {{applicant_name}},

Congratulations!

After reviewing your application, you're an excellent fit, and we would love to have you on our team!

One of our Remote Army managers will have an onboarding call with you to set you up and explain the contract.

RA Orientation Schedule:

[DATE & TIME]

We will send you a separate email for the Zoom invite for the onboarding call.

If the schedule works, please email me back with a simple statement “Yes, I'm in!”

If you have any questions, feel free to let me know. I am looking forward to working with you! Once again, congratulations, and welcome to the team!

Thank you
MESSAGE
    ],
    ['key' => 'offer_sent', 'label' => 'Offer Sent', 'tone' => 'olive', 'sort_order' => 50, 'enabled' => true, 'is_default' => false,
     'email_heading' => "Finally! Here's your Job offer!", 'email_footer' => '', 'subject_template' => "Finally! Here's your Job offer!",
     'message_template' => <<<'MESSAGE'
Hi {{applicant_name}},

Welcome to the team!

If this job offer is acceptable, please email me back with a simple statement of “I Accept!” so we can proceed to the next steps.

Payment:

We will pay you ($xx/week).

Client Onboarding Schedule:

[DATE & TIME]

Start date:

[DATE & TIME]

You will be paid every Monday before midnight (US Pacific Time) for the previous week’s work via Unionbank Payroll.

After confirming, please expect a welcome packet email from RemoteArmy Support team:
- RemoteArmy PH Agreement
- Employee Information Sheet
- Payroll Set Up

If you have any questions, feel free to let me know. I am looking forward to working with you! Once again, congratulations, and welcome to the team!

Thank you
MESSAGE
    ],
    ['key' => 'onboarded', 'label' => 'Onboarded', 'tone' => 'olive', 'sort_order' => 60, 'enabled' => true, 'is_default' => false,
     'email_heading' => 'Welcome To Remote Army', 'email_footer' => '', 'subject_template' => 'Welcome to Remote Army',
     'message_template' => <<<'MESSAGE'
Dear {{applicant_name}},

We are thrilled to welcome you to the RemoteArmy Human Resource Management Services team! We are excited to have you join our team and contribute to our mission of providing exceptional services to our clients.

Please see this link, [Remote Army Employment Policy Agreement Reading](https://drive.google.com/drive/folders/1VzAs26qYADhxATBBqa9UE9nJuti-Ek9s), where the RemoteArmy Human Resource Management Services Employment Policy Agreement is read aloud for your convenience.

As part of the onboarding process, we have sent you the RemoteArmy Human Resource Management Services Employment Policy Agreement for your e-signature. Please carefully review the agreement and sign it as soon as possible.

Additionally, please complete the [Remote Army Employee Information Form Link](https://forms.gle/Wao2oi5RM8Z2pgcn7), which will help us ensure accurate and up-to-date records for you in our system.

We have also invited you to join our team's communication platform, Slack. Please accept this invitation so that you can stay connected with the team and receive important updates.

For your payroll account, Remote Army is banking with Unionbank of the Philippines; if you already have a UB account, kindly write the account number in the Remote Army Employee Information Link; if you don't have an account with Unionbank, Remote Army will create one for you.

Please let us know if you have any questions or concerns about the onboarding process. We are here to support you every step of the way.

Once again, welcome to the team at RemoteArmy Human Resource Management Services!

Best regards,
Remote Army Management
MESSAGE
    ],
];
