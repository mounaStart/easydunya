import { createClient, type SupabaseClient } from "@supabase/supabase-js";

const url =
  (import.meta.env.VITE_SUPABASE_URL as string | undefined)?.trim() ||
  "https://prfmqfnaqtmyfyxqjeli.supabase.co";
const key = (import.meta.env.VITE_SUPABASE_ANON_KEY as string | undefined)?.trim() ?? "";

/**
 * Session agence séparée de la session passager/admin : un employé d'agence
 * et un passager peuvent être connectés sur le même appareil sans conflit.
 */
export const agencySupabase: SupabaseClient = createClient(url, key || "missing-anon-key", {
  auth: {
    storageKey: "ed-agency-auth",
    persistSession: true,
    autoRefreshToken: true,
    detectSessionInUrl: false,
  },
  realtime: { params: { eventsPerSecond: 5 } },
});

export const AGENCY_EMAIL_DOMAIN = "agence.easydunya.app";
export const AGENCY_LOGIN_RE = /^[a-z0-9][a-z0-9._-]{1,39}$/;

export function agencyLoginToEmail(login: string): string {
  return `${login.trim().toLowerCase()}@${AGENCY_EMAIL_DOMAIN}`;
}

/** Message lisible d'une erreur Edge Function (corps JSON `{ error }`). */
export async function functionErrorMessage(error: unknown, fallback: string): Promise<string> {
  const ctx = (error as { context?: Response } | null)?.context;
  if (ctx && typeof ctx.json === "function") {
    try {
      const body = (await ctx.json()) as { error?: string };
      if (body?.error) return body.error;
    } catch {
      /* corps non JSON */
    }
  }
  return fallback;
}
