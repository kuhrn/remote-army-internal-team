import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import '../styles.css';
import './careers.css';
import Apply from './Apply';
import { Landing, Privacy, ThankYou } from './Pages';
import { Shell } from './Shell';

// The public careers site. A separate page from the dashboard: visitors never download the dashboard's code.
const path = window.location.pathname.replace(/\/+$/, '');
const [title, page] = path === '/apply' ? ['Application Form', <Apply />] : path === '/thank-you' ? ['Application received', <ThankYou />] : path === '/privacy' ? ['Privacy Notice', <Privacy />] : ['Careers', <Landing />];
document.title = `${title} · Remote Army PH`;
createRoot(document.getElementById('root')!).render(<StrictMode><Shell>{page}</Shell></StrictMode>);
