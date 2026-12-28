import type { ReactNode } from 'react';
import logo from './logo.png';

/** In development the dashboard owns "/", so the careers page is at /careers there. */
export const HOME = import.meta.env.DEV ? '/careers' : '/';

/** The frame of every careers page. It follows the look of remotearmyph.com (careers.css). */
export function Shell({ children }: { children: ReactNode }) {
  return (
    <div className="careers">
      <header className="ca-wrap ca-head">
        <a href={HOME} aria-label="Remote Army careers"><img src={logo} alt="Remote Army" width={75} height={75} /></a>
        <nav aria-label="Main"><a className="ca-nav ca-hide" href={`${HOME}#how-it-works`}>How it works</a><a className="ca-nav ca-hide" href="/privacy">Privacy</a><a className="ca-btn ca-olive" href="/apply">Apply now</a></nav>
      </header>
      <main>{children}</main>
      <footer className="ca-foot">
        <div className="ca-wrap ca-foot-in">
          <p className="ca-label">Remote Army PH</p>
          <nav aria-label="Footer"><a href="https://remotearmyph.com" target="_blank" rel="noreferrer">About Remote Army PH</a><a href="/privacy">Privacy notice</a><a href="/admin/login">Team login</a></nav>
        </div>
        <p className="ca-copy"><span className="ca-wrap">© {new Date().getFullYear()} Remote Army PH. All rights reserved.</span></p>
      </footer>
    </div>
  );
}
