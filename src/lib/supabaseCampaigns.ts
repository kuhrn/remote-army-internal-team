// The Campaigns pages on the real database (0013_campaigns.sql and 0014_nurture_results.sql hold the rules).
import type { SupabaseClient } from '@supabase/supabase-js';
import { cleanCampaign, cleanSettings, cleanTemplate, type Added, type Block, type CampaignsApi, type LeftOut } from './campaigns';
import { chunks, fetchAll } from './fetchAll';
import { LEADS_PER_PAGE, leadFilter, leadSort } from './leads';
import { addDays, today } from './time';

const PLACE = 'step,due,state,reason,sent,last_sent_on';
const one = <T>(r: { data: T; error: { message: string } | null }): T => { if (r.error) throw new Error(r.error.message); return r.data; };
/** A change that must touch a row; none means someone deleted it meanwhile. */
const hit = (r: { data: unknown[] | null; error: { message: string } | null }, what: string) => { if (!one(r)?.length) throw new Error(`This ${what} is no longer there.`); };

export function supabaseCampaigns(sb: SupabaseClient): CampaignsApi {
  return {
    async campaigns() { return one(await sb.rpc('campaign_list')); },
    async campaignToday() { return one(await sb.rpc('campaign_today')); },
    async saveCampaign(id, c) {
      const row = cleanCampaign(c);
      if (!id) return one(await sb.from('campaigns').insert(row).select('id').single())!.id;
      hit(await sb.from('campaigns').update(row).eq('id', id).select('id'), 'campaign');
      return id;
    },
    async setCampaignState(id, state) { hit(await sb.from('campaigns').update({ state }).eq('id', id).select('id'), 'campaign'); },
    async deleteCampaign(id) { one(await sb.from('campaigns').delete().eq('id', id)); },
    async campaignLeads(id, page) {
      const size = LEADS_PER_PAGE;
      const r = await sb.from('campaign_leads').select(`lead_id,${PLACE},leads(name,company)`, { count: 'exact' }).eq('campaign_id', id)
        .order('state').order('due', { nullsFirst: false }).order('added_at').order('lead_id').range((page - 1) * size, page * size - 1);
      if (r.error?.code === 'PGRST103' && page > 1) return this.campaignLeads(id, 1);
      const rows = one(r) as unknown as ({ leads: { name: string; company: string | null } } & Awaited<ReturnType<CampaignsApi['campaignLeads']>>['rows'][number])[];
      return { rows: rows.map(({ leads, ...m }) => ({ ...m, ...leads })), total: r.count ?? 0, page, pages: Math.max(1, Math.ceil((r.count ?? 0) / size)) };
    },
    async addToCampaign(id, which) {
      const ids = Array.isArray(which) ? which
        : (await fetchAll<{ id: string }>((f, t, first) => leadSort(leadFilter(sb.from('leads').select('id', first ? { count: 'exact' } : undefined), which, today(), addDays(today(), 7)), which).range(f, t))).map((l) => l.id);
      const all: Added = { added: 0 };
      for (const part of chunks(ids, 1000)) {
        const r = one(await sb.rpc('campaign_add', { p_campaign: id, p_leads: part })) as Added;
        for (const [k, n] of Object.entries(r)) all[k as LeftOut] = (all[k as LeftOut] ?? 0) + n;
      }
      return all;
    },
    async takeOutOfCampaign(id, lead) { one(await sb.rpc('campaign_take_out', { p_campaign: id, p_lead: lead })); },
    async campaignStep(i, sent) { one(await sb.rpc('campaign_step', { p_campaign: i.campaign_id, p_lead: i.lead_id, p_step: i.step, p_sent: sent })); },
    async notNow(lead) { return one(await sb.rpc('campaign_not_now', { p_lead: lead })); },
    async nurtureReady() { return one(await sb.rpc('nurture_ready')); },
    async leadCampaigns(lead) {
      const rows = one(await sb.from('campaign_leads').select(`campaign_id,${PLACE},campaigns(name,steps)`).eq('lead_id', lead).order('added_at', { ascending: false })) as unknown as
        ({ campaigns: { name: string; steps: unknown[] } } & Omit<Awaited<ReturnType<CampaignsApi['leadCampaigns']>>[number], 'campaign' | 'steps'>)[];
      return rows.map(({ campaigns: c, ...m }) => ({ ...m, campaign: c.name, steps: c.steps.length }));
    },
    async messageTemplates() { return one(await sb.from('lead_templates').select('id,name,subject,body').order('created_at').order('id')) ?? []; },
    async saveMessage(id, t) {
      const row = cleanTemplate(t);
      if (id) hit(await sb.from('lead_templates').update(row).eq('id', id).select('id'), 'template'); else one(await sb.from('lead_templates').insert(row));
    },
    async deleteMessage(id) { one(await sb.from('lead_templates').delete().eq('id', id)); },
    async campaignSettings() { return one(await sb.from('campaign_settings').select('footer,send_from').maybeSingle()) ?? { footer: '', send_from: '' }; },
    async saveCampaignSettings(s) { hit(await sb.from('campaign_settings').update(cleanSettings(s)).eq('id', true).select('id'), 'setting'); },
    async blocks() { return await fetchAll<Block>((f, t, first) => sb.from('lead_blocks').select('*', first ? { count: 'exact' } : undefined).order('created_at', { ascending: false }).order('key').range(f, t)); },
    async block(b) { const { error } = await sb.from('lead_blocks').insert(b); if (error && error.code !== '23505') throw new Error(error.message); }, // already on the list is fine
    async unblock(key) { one(await sb.from('lead_blocks').delete().eq('key', key)); },
  };
}
