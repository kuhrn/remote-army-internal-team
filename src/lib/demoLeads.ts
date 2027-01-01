// Made-up leads for demo mode. The names and addresses are invented (.example can't exist).
import { LEAD_NICHES, LEAD_SOURCES, LEAD_STATUSES, type Lead } from './leads';
import { addDays, today } from './time';

const FIRST = ['Ava', 'Liam', 'Nora', 'Ethan', 'Mia', 'Owen', 'Ruth', 'Caleb', 'Iris', 'Jonah', 'Tessa'], LAST = ['Marlow', 'Quill', 'Hargrove', 'Penn', 'Ostrander', 'Vale', 'Whitlock'];
const FIRMS = ['Bright Harbor', 'Northgate', 'Willow & Co', 'Summit Ledger', 'Clearwater', 'Oak Street', 'Blue Finch', 'Granite Peak', 'Lantern'], COUNTRY = ['United States', 'Australia', 'Canada', 'United Kingdom'];
const STAGE = [0, 0, 2, 0, 1, 2, 0, 4, 1, 3, 0, 2, 8, 5, 0, 1, 6, 0, 2, 7];

export function sampleLeads(owner: string | null): Lead[] {
  const day = today();
  return Array.from({ length: 64 }, (_, i) => {
    const name = `${FIRST[i % 11]} ${LAST[i % 7]}`, company = FIRMS[i % 9], status = LEAD_STATUSES[STAGE[i % 20]], old = i % 13 === 5, at = `${addDays(day, -i)}T03:${String(i % 60).padStart(2, '0')}:00.000Z`;
    return {
      id: crypto.randomUUID(), name, company, email: old ? null : `${name.split(' ')[0].toLowerCase()}@${company.toLowerCase().replace(/[^a-z]+/g, '')}${i}.example`, phone: old || i % 2 ? null : `+1 555 01${String(i).padStart(2, '0')}`,
      links: old || i % 3 ? null : `https://www.linkedin.com/in/sample-${i}`, country: COUNTRY[i % 4], niche: LEAD_NICHES[i % 10], source: LEAD_SOURCES[i % 5], priority: i % 4 ? null : (['High', 'Medium', 'Low'] as const)[(i / 4) % 3],
      status, notes: i % 5 ? null : 'Made-up lead for trying the page.', first_contact: status === 'New' ? null : addDays(day, -Math.min(i, 20)), next_follow_up: status === 'New' || i % 3 === 0 ? null : addDays(day, (i % 12) - 5),
      owner: i % 6 ? null : owner, created_by: owner, created_at: at, updated_at: at,
    };
  });
}
