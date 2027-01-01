import type { Campaign } from '../../lib/campaigns';
import { Empty } from '../ui';
import { StateBadge, campaignLink, count } from './common';

const share = (n: number, of: number) => (of ? `${Math.round((100 * n) / of)}%` : '');
const RESULTS = [['replied', 'Replies'], ['booked', 'Calls booked'], ['clients', 'Clients']] as const;

/** What came out of every campaign that contacted someone, in people. */
export default function Results({ all }: { all: Campaign[] }) {
  const rows = all.filter((c) => c.contacted > 0);
  if (!rows.length) return <Empty>No results yet. They show up here once the first message is marked as sent.</Empty>;
  return (
    <div className="stack">
      <div className="table-wrap"><table className="table camp-results">
        <thead><tr>{['Campaign', 'Contacted', 'Sent', ...RESULTS.map(([, t]) => t)].map((h, i) => <th key={h} scope="col" className={i ? 'camp-num' : ''}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((c) => (
          <tr key={c.id}>
            <td className="camp-who"><a href={campaignLink({ campaign: c.id })}><strong>{c.name}</strong></a><div><StateBadge s={c.state} /></div></td>
            <td className="camp-num">{c.contacted.toLocaleString('en-US')}</td><td className="camp-num">{c.sent.toLocaleString('en-US')}</td>
            {RESULTS.map(([k]) => <td key={k} className="camp-num"><strong>{c[k].toLocaleString('en-US')}</strong> <span className="muted small">{share(c[k], c.contacted)}</span></td>)}
          </tr>
        ))}</tbody>
      </table></div>
      <p className="muted small">Contacted is people, Sent is messages. The percentages are of the people contacted. Each result counts for the campaign that contacted the lead last.</p>
      <p className="muted small">Replies: “They replied”, “Not now”, or the status Replied, Qualified, Booked or Closed. Calls booked: the status Booked, or a logged meeting. Clients: the status Closed. “Not Interested” alone isn’t counted as a reply.</p>
    </div>
  );
}

export const ResultLine = ({ c }: { c: Campaign }) => (c.contacted ? <p className="muted small">{count(c.contacted, 'person').replace('persons', 'people')} contacted · {c.replied} replied · {c.booked} booked a call · {count(c.clients, 'client')}</p> : null);
