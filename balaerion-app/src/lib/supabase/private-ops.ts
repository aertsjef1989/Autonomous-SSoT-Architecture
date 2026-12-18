import 'server-only';
import { createClient, type SupabaseClient } from '@supabase/supabase-js';

let cachedPrivateOpsClient: SupabaseClient | null = null;
let cachedKeySignature = '';

/**
 * Single shared server-only Supabase client for Air-Gapped Private Ops DB
 * (Pillar 4 Finance OS, Pillar 5 Career OS, and Owner Chat Threads).
 *
 * Isolation invariant:
 * - Reads ONLY `FINANCE_SUPABASE_URL` and `FINANCE_SUPABASE_SERVICE_ROLE_KEY`.
 * - NEVER falls back to Public Portfolio DB (`NEXT_PUBLIC_SUPABASE_URL` / `SUPABASE_SERVICE_ROLE_KEY`).
 * - Returns `null` cleanly when unset so routes and pages degrade safely to Demo/Replay mode.
 */
export function isPrivateOpsConfigured(env: NodeJS.ProcessEnv = process.env): boolean {
  const url = (env.FINANCE_SUPABASE_URL ?? '').trim();
  const key = (env.FINANCE_SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  return Boolean(url && key);
}

export function getPrivateOpsClient(env: NodeJS.ProcessEnv = process.env): SupabaseClient | null {
  const url = (env.FINANCE_SUPABASE_URL ?? '').trim();
  const serviceKey = (env.FINANCE_SUPABASE_SERVICE_ROLE_KEY ?? '').trim();
  if (!url || !serviceKey) {
    return null;
  }

  const sig = `${url}::${serviceKey.length}`;
  if (cachedPrivateOpsClient && cachedKeySignature === sig) {
    return cachedPrivateOpsClient;
  }

  cachedPrivateOpsClient = createClient(url, serviceKey, {
    auth: {
      persistSession: false,
      autoRefreshToken: false,
    },
  });
  cachedKeySignature = sig;
  return cachedPrivateOpsClient;
}
