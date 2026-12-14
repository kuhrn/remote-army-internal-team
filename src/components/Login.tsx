import { useState } from 'react';
import type { Backend } from '../lib/types';
import { Logo } from './ui';

export default function Login({ backend, onDemo }: { backend: Backend; onDemo: () => void }) {
  const [email, setEmail] = useState('');
  const [state, setState] = useState<'idle' | 'sending' | 'sent'>('idle');
  const [error, setError] = useState('');
  const demo = backend.mode === 'demo';

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError(''); setState('sending');
    try { await backend.signInWithEmail(email.trim()); setState('sent'); }
    catch (err) { setError((err as Error).message); setState('idle'); }
  }
  async function google() {
    setError('');
    try { await backend.signInWithGoogle(); } catch (err) { setError((err as Error).message); }
  }

  return (
    <main className="login-wrap">
      <div className="login glass">
        <Logo size={64} />
        <h1>Remote Army Internal Team</h1>
        {demo ? (
          <>
            <p className="muted">Demo mode with sample data. Choose who to view the dashboard as.</p>
            <div className="demo-users">
              {backend.demoUsers!().map((u) => (
                <button key={u.id} className="btn btn-ghost demo-user" onClick={async () => { await backend.demoSignIn!(u.id); onDemo(); }}>
                  <strong>{u.full_name}</strong>
                  <span className="muted">{backend.demoRoleName!(u)}{u.role === 'admin' ? ' · sees everything' : ''}</span>
                </button>
              ))}
            </div>
            <p className="fine">Connect Supabase (see README) to turn on real sign-in.</p>
          </>
        ) : state === 'sent' ? (
          <p className="muted" role="status">Check <strong>{email}</strong> for a sign-in link. You can close this tab.</p>
        ) : (
          <>
            <p className="muted">Sign in with the email Kern invited.</p>
            <button className="btn btn-ghost btn-block" onClick={google}>
              <svg width="16" height="16" viewBox="0 0 48 48" aria-hidden="true"><path fill="#4285F4" d="M45 24.5c0-1.6-.1-3.1-.4-4.5H24v8.5h11.8c-.5 2.8-2 5.1-4.4 6.7v5.6h7.1c4.2-3.8 6.5-9.5 6.5-16.3z"/><path fill="#34A853" d="M24 46c5.9 0 10.9-2 14.5-5.3l-7.1-5.6c-2 1.3-4.5 2.1-7.4 2.1-5.7 0-10.5-3.8-12.2-9H4.5v5.8C8.1 41.1 15.5 46 24 46z"/><path fill="#FBBC05" d="M11.8 28.2c-.4-1.3-.7-2.7-.7-4.2s.3-2.9.7-4.2V14H4.5C3 17 2.2 20.4 2.2 24s.8 7 2.3 10l7.3-5.8z"/><path fill="#EA4335" d="M24 10.8c3.2 0 6.1 1.1 8.4 3.3l6.3-6.3C34.9 4.2 29.9 2 24 2 15.5 2 8.1 6.9 4.5 14l7.3 5.8c1.7-5.2 6.5-9 12.2-9z"/></svg>
              Continue with Google
            </button>
            <div className="or"><span>or</span></div>
            <form onSubmit={submit} className="stack">
              <label className="sr-only" htmlFor="email">Email</label>
              <input id="email" type="email" required placeholder="you@remotearmyph.com" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
              <button className="btn btn-primary btn-block" disabled={state === 'sending'}>{state === 'sending' ? 'Sending…' : 'Email me a sign-in link'}</button>
            </form>
          </>
        )}
        {error && <p className="error" role="alert">{error}</p>}
      </div>
    </main>
  );
}
