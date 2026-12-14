import type { Backend } from './types';
import { createSupabaseBackend } from './supabaseBackend';
import { createDemoBackend } from './demoBackend';

const url = import.meta.env.VITE_SUPABASE_URL as string | undefined;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined;

/** Live Supabase when configured; otherwise demo mode with sample data. */
export const backend: Backend = url && key && !url.includes('YOUR-PROJECT') ? createSupabaseBackend(url, key) : createDemoBackend();
