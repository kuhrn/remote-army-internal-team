import { CAMPAIGN_STATES, CHANNELS, type CampaignState, type Step } from '../../lib/campaigns';
import { Badge } from '../ui';
import './campaigns.css';

export type View = '' | 'campaigns' | 'nurture' | 'results' | 'templates' | 'blocked';
/** The view and the open campaign live in the link, so they can be shared and Back works. */
export const campaignLink = (q: { view?: View; campaign?: string; page?: number } = {}) => {
  const p = new URLSearchParams(); for (const [k, v] of Object.entries(q)) if (v && !(k === 'page' && v === 1)) p.set(k, String(v));
  return `#/d/lead-generation/campaigns${p.size ? `?${p}` : ''}`;
};
const KIND = { draft: 'muted', running: 'done', paused: 'progress', ended: 'muted' } as const;
export const StateBadge = ({ s }: { s: CampaignState }) => <Badge kind={KIND[s]}>{CAMPAIGN_STATES[s]}</Badge>;
export const count = (n: number, what: string) => `${n.toLocaleString('en-US')} ${n === 1 ? what : `${what}s`}`;
/** What "Not now" says when it's done. */
export const notNowText = (name: string) => (onList: boolean) => `${name}: ${onList ? 'moved to nurture, next email in a month' : 'follow up again in a month'}`;
export const planText = (steps: Step[]) => steps.map((s) => `Day ${s.day} ${CHANNELS[s.channel].label.replace(/^(Email|Call)/, (w) => w.toLowerCase())}`).join(' · ');
