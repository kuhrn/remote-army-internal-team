import { useEffect, useState, type ReactNode } from 'react';
import type { FormInfo } from './form';
import { HOME } from './Shell';

export function Landing() {
  // The section doesn't exist yet when the browser looks for it, so go there once it does.
  useEffect(() => { if (window.location.hash) document.getElementById(window.location.hash.slice(1))?.scrollIntoView({ behavior: 'instant' }); }, []);
  const steps = [
    ['Submit your application', 'Choose your preferred role, tell us about your experience, and upload your documents.'],
    ['Our team reviews it', 'We review your background, skills, and availability for the role you selected.'],
    ['Hear from us if there’s a match', 'We’ll contact you about next steps using the details in your application.'],
  ];
  return (
    <>
      <section className="ca-hero">
        <Network />
        <div className="ca-wrap">
          <h1>Find your place at <span>Remote Army PH.</span></h1>
          <p>Tell our hiring team about your experience, preferred role, and availability.</p>
          <div className="ca-actions"><a className="ca-btn ca-black" href="/apply">Start your application</a><a className="ca-btn ca-line" href="#how-it-works">How it works</a></div>
        </div>
      </section>
      <section className="ca-dark" aria-labelledby="ready">
        <div className="ca-wrap ca-split">
          <h2 id="ready">Have these ready</h2>
          <div className="ca-card">
            <ul className="ca-ticks"><li>Your résumé as a PDF</li><li>A screenshot of your internet speed test</li><li>A 2-minute video of you, uploaded to Google Drive</li></ul>
            <p>You’ll also be asked about your experience, skills, availability, and expected rate.</p>
            <a className="ca-btn ca-white" href="/apply">Apply now</a>
          </div>
        </div>
      </section>
      <section id="how-it-works" className="ca-band" aria-labelledby="how">
        <div className="ca-wrap">
          <h2 id="how">How it <span>works</span></h2>
          <ol className="ca-steps">{steps.map(([t, d], i) => <li key={t}><span className="ca-num" aria-hidden="true">{i + 1}</span><h3>{t}</h3><p>{d}</p></li>)}</ol>
        </div>
      </section>
    </>
  );
}

/** The faint web of lines behind the main website's first heading. */
function Network() {
  const p = [[30, 70], [120, 24], [205, 96], [300, 40], [372, 118], [470, 52], [566, 126], [84, 176], [176, 214], [268, 158], [352, 236], [452, 190], [540, 262], [140, 304], [250, 332], [400, 318], [508, 364]];
  const l = [[0, 1], [1, 2], [2, 3], [3, 4], [4, 5], [5, 6], [0, 7], [7, 8], [8, 9], [9, 2], [9, 4], [9, 10], [10, 11], [11, 4], [11, 6], [11, 12], [8, 13], [13, 14], [14, 10], [14, 15], [15, 12], [15, 16], [16, 12], [1, 9], [5, 11], [7, 13], [10, 15]];
  return (
    <svg className="ca-net" viewBox="0 0 600 390" aria-hidden="true">
      {l.map(([a, b]) => <line key={`${a}-${b}`} x1={p[a][0]} y1={p[a][1]} x2={p[b][0]} y2={p[b][1]} />)}
      {p.map(([x, y]) => <circle key={`${x}-${y}`} cx={x} cy={y} r="2.4" />)}
    </svg>
  );
}

export function ThankYou() {
  const ref = /^#(RA-\d{4}-\d{5,})$/.exec(window.location.hash)?.[1];
  if (!ref) {
    return (
      <section className="ca-wrap ca-page ca-done">
        <h1>No application <span>to show</span></h1>
        <p>This page shows your reference number right after you apply.</p>
        <a className="ca-btn ca-black" href="/apply">Start your application</a>
      </section>
    );
  }
  return (
    <section className="ca-wrap ca-page ca-done">
      <h1>Your application <span>is in.</span></h1>
      <p>Thank you for applying to Remote Army PH. Our hiring team will review your experience and contact you if there’s a next step for your application.</p>
      <div className="ca-ref"><p className="ca-label">Your reference number</p><p className="ca-ref-no">{ref}</p><p>Keep it for future enquiries.</p></div>
      <a className="ca-btn ca-black" href={HOME}>Return to careers</a>
    </section>
  );
}

/** The questions and notice come from the hiring app, so there is one place to change them. */
export function useForm() {
  const [info, setInfo] = useState<FormInfo | null>(null);
  const [failed, setFailed] = useState(false);
  const [turn, setTurn] = useState(0);
  useEffect(() => {
    setFailed(false);
    fetch('/form-api/form').then((r) => { if (!r.ok) throw new Error(); return r.json(); }).then(setInfo, () => setFailed(true));
  }, [turn]);
  const wait: ReactNode = failed
    ? <section className="ca-ref" role="alert"><h2>This page couldn’t load</h2><p>Check your internet connection, then try again.</p><button className="ca-btn ca-black" onClick={() => setTurn((n) => n + 1)}>Try again</button></section>
    : <div className="ca-wait" aria-busy="true"><span /><span /><span /></div>;
  return { info, wait };
}

export function Privacy() {
  const { info, wait } = useForm();
  if (!info) return <div className="ca-wrap ca-page">{wait}</div>;
  const p = info.privacy;
  const list = (items: string[]) => <ul>{items.map((x) => <li key={x}>{x}</li>)}</ul>;
  return (
    <article className="ca-wrap ca-page ca-notice">
      <h1>Privacy <span>Notice</span></h1>
      <p>{p.form_intro}</p>
      <p className="ca-label">Version {p.version}</p>
      <h2>Who is responsible?</h2>
      <p><strong>{p.controller_name}</strong> is the organization currently named for this demo application and the hiring application and administration contact.</p><p className="ca-muted">{p.controller_note}</p>
      <h2>Information we collect</h2><p>Depending on what you provide, this application may collect:</p>{list(p.collected_information)}
      <h2>How we use it</h2><p>{p.form_processing_summary}</p>{list(p.purposes)}
      <h2>Recruitment communications</h2>
      <p>Communications needed to manage an application or interview are operational communications, not marketing. They may include:</p>{list(p.operational_communications)}
      <p>General updates, announcements, events, programs, community opportunities, and other promotional messages are optional marketing communications. You can decline or withdraw marketing consent without affecting your application, selection, or participation.</p>
      <h2>Who may access it?</h2><p>Information may be accessed only by people or organizations with a legitimate role in operating the hiring process, including:</p>{list(p.authorized_access)}
      <p>Personal information is not sold and is not freely shared with unrelated third parties.</p>
      <h2>Security and retention</h2>
      <p>Reasonable organizational, physical, and technical safeguards are used to protect personal information. No method of storage or transmission can be promised to be completely secure.</p>
      <p>Personal information will be retained only for as long as reasonably necessary for the declared application, recruitment, administrative, legal, or operational purposes. The final retention schedule requires production confirmation.</p>
      <h2>Your privacy rights</h2><p>Subject to applicable conditions and limits under the Data Privacy Act, you may have the right to:</p>{list(p.rights)}
      <h2>Questions or requests</h2><p>For privacy questions or requests, use the contact below once it has been configured for production:</p><p>{p.contact_label}: <strong>{p.contact_value}</strong></p>
      <h2>Production review required</h2>
      <p>This demo is designed with privacy-by-design principles. Before production use, the team should confirm the legal/business identity of the Personal Information Controller, privacy contact details, retention schedule, actual service-provider recipients, final notice wording, and Remote Army PH data-sharing responsibilities.</p>
      <p><a className="ca-btn ca-olive" href="/apply">Go to the application</a></p>
    </article>
  );
}
