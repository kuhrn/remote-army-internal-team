import type { ReactNode } from 'react';
import { Logo } from '../components/ui';

/** In development the dashboard owns "/", so the careers page is at /careers there. */
export const HOME = import.meta.env.DEV ? '/careers' : '/';

export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="careers">
      <div className="bg" aria-hidden="true"><span className="blob b4" /><span className="blob b1" /><span className="blob b2" /><span className="blob b3" /><span className="blob b5" /></div>
      <header className="ca-head glass">
        <a href={HOME} className="brand"><Logo size={36} /><span>Remote Army <em>Careers</em></span></a>
        <nav aria-label="Main"><a className="ca-hide" href={`${HOME}#how-it-works`}>How it works</a><a className="ca-hide" href="/privacy">Privacy</a><a className="btn btn-primary btn-sm" href="/apply">Apply now</a></nav>
      </header>
      <main>{children}</main>
      <footer className="ca-foot">
        <p>© {new Date().getFullYear()} Remote Army PH. All rights reserved.</p>
        <nav aria-label="Footer"><a href="https://remotearmyph.com" target="_blank" rel="noreferrer">About Remote Army PH</a><a href="/privacy">Privacy notice</a><a href="/admin/login">Team login</a></nav>
      </footer>
    </div>
  );
}
