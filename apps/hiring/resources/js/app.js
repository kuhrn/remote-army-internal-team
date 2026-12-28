import './bootstrap';

document.addEventListener('DOMContentLoaded', () => {
    const toggle = document.querySelector('[data-mobile-toggle]');
    const nav = document.querySelector('[data-mobile-nav]');

    if (toggle && nav) {
        toggle.addEventListener('click', () => {
            const isOpen = nav.classList.toggle('is-open');
            toggle.setAttribute('aria-expanded', String(isOpen));
        });

        nav.querySelectorAll('a').forEach((link) => {
            link.addEventListener('click', () => { nav.classList.remove('is-open'); toggle.setAttribute('aria-expanded', 'false'); });
        });
    }

    document.querySelectorAll('[data-password-toggle]').forEach((button) => {
        const input = document.getElementById(button.dataset.passwordToggle);

        if (!input) {
            return;
        }

        button.addEventListener('click', () => {
            const isVisible = input.type === 'text';
            const action = isVisible ? 'Show' : 'Hide';
            const label = `${action} ${button.dataset.passwordName}`;

            input.type = isVisible ? 'password' : 'text';
            button.setAttribute('aria-label', label);
            button.setAttribute('aria-pressed', String(!isVisible));
            button.querySelector('.sr-only').textContent = label;
        });
    });

    const syncConditionalField = (source) => {
        const target = document.getElementById(source.dataset.conditionalTarget);

        if (!target) {
            return;
        }

        const shouldShow = source.value === source.dataset.conditionalValue;
        target.hidden = !shouldShow;
        target.querySelectorAll('input, select, textarea').forEach((input) => {
            input.disabled = !shouldShow;
        });
    };

    document.querySelectorAll('[data-conditional-target][data-conditional-value]').forEach((source) => {
        source.addEventListener('change', () => syncConditionalField(source));
        syncConditionalField(source);
    });

    const aiTools = [...document.querySelectorAll('[data-ai-tool]')];
    const aiToolsOther = document.getElementById('ai_tools_other');

    if (aiTools.length && aiToolsOther) {
        const syncAiToolsOther = () => {
            const shouldShow = aiTools.some((tool) => tool.checked && tool.dataset.aiTool === 'other');
            aiToolsOther.hidden = !shouldShow;
            aiToolsOther.querySelectorAll('input, select, textarea').forEach((input) => {
                input.disabled = !shouldShow;
            });
        };

        aiTools.forEach((tool) => tool.addEventListener('change', syncAiToolsOther));
        syncAiToolsOther();
    }

    const applicationForm = document.querySelector('[data-application-form]');

    if (applicationForm) {
        applicationForm.addEventListener('submit', () => {
            const submitButton = applicationForm.querySelector('button[type="submit"]');

            if (!submitButton || submitButton.disabled) {
                return;
            }

            submitButton.disabled = true;
            submitButton.classList.add('is-loading');
            submitButton.setAttribute('aria-busy', 'true');

            const labelNode = [...submitButton.childNodes].find(
                (node) => node.nodeType === Node.TEXT_NODE && node.textContent.trim(),
            );

            if (labelNode) {
                labelNode.textContent = 'Submitting… ';
            }
        });
    }
});

// File size feedback before the browser sends a multipart request.
document.querySelectorAll('[data-upload-limit]').forEach((input) => {
    input.addEventListener('change', () => {
        const oversized = input.files[0] && input.files[0].size > Number(input.dataset.uploadLimit);
        input.setCustomValidity(oversized ? 'Please choose a file that is 10 MB or smaller.' : '');
        const error = document.getElementById(`${input.id}_error`);
        if (error) { error.textContent = oversized ? 'Please choose a file that is 10 MB or smaller.' : ''; error.hidden = !oversized; }
        input.setAttribute('aria-invalid', String(Boolean(oversized)));
    });
});
window.addEventListener('pageshow', () => {
    document.querySelectorAll('[data-application-form] button[type="submit"]').forEach((button) => {
        button.disabled = false; button.classList.remove('is-loading'); button.removeAttribute('aria-busy');
        const label = [...button.childNodes].find((node) => node.nodeType === Node.TEXT_NODE && node.textContent.includes('Submitting'));
        if (label) label.textContent = button.closest('form').querySelector('[name="_method"]') ? 'Save applicant changes ' : 'Submit application ';
    });
});
