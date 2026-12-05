// Déployer : supabase functions deploy password-reset-sms --project-ref prfmqfnaqtmyfyxqjeli --no-verify-jwt
// Secrets requis (Dashboard → Edge Functions → Secrets) :
//   TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, et TWILIO_FROM (numéro ou nom
//   d'expéditeur) ou TWILIO_MESSAGING_SERVICE_SID.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const TWILIO_ACCOUNT_SID = Deno.env.get("TWILIO_ACCOUNT_SID") ?? "";
const TWILIO_AUTH_TOKEN = Deno.env.get("TWILIO_AUTH_TOKEN") ?? "";
const TWILIO_FROM = Deno.env.get("TWILIO_FROM") ?? "";
const TWILIO_MESSAGING_SERVICE_SID = Deno.env.get("TWILIO_MESSAGING_SERVICE_SID") ?? "";

const CODE_TTL_MINUTES = 10;
const MAX_ATTEMPTS = 5;
const RESEND_DELAY_SECONDS = 60;
const MAX_PER_PHONE_PER_HOUR = 3;
const MAX_PER_IP_PER_HOUR = 10;

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

// Les erreurs métier sont renvoyées en 200 + { error } : supabase-js masque
// le corps des réponses non-2xx derrière un message générique.
function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function normalizePhone(raw: string): string {
  let digits = (raw || "").replace(/\D/g, "");
  if (digits.startsWith("222") && digits.length === 11) digits = digits.slice(3);
  return digits;
}

function toE164(phone: string): string {
  return phone.length === 8 ? `+222${phone}` : `+${phone}`;
}

function generateCode(): string {
  const buf = new Uint32Array(1);
  const bound = Math.floor(0x100000000 / 1_000_000) * 1_000_000;
  do {
    crypto.getRandomValues(buf);
  } while (buf[0] >= bound);
  return String(buf[0] % 1_000_000).padStart(6, "0");
}

async function hashCode(code: string, phone: string): Promise<string> {
  const data = new TextEncoder().encode(`${phone}:${code}:${SERVICE_ROLE_KEY}`);
  const digest = await crypto.subtle.digest("SHA-256", data);
  return Array.from(new Uint8Array(digest))
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

function safeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return diff === 0;
}

function clientIp(req: Request): string {
  const fwd = req.headers.get("x-forwarded-for") ?? "";
  return fwd.split(",")[0].trim() || req.headers.get("cf-connecting-ip") || "unknown";
}

function smsConfigured(): boolean {
  return Boolean(
    TWILIO_ACCOUNT_SID && TWILIO_AUTH_TOKEN && (TWILIO_FROM || TWILIO_MESSAGING_SERVICE_SID)
  );
}

async function sendSms(to: string, body: string): Promise<boolean> {
  const params = new URLSearchParams({ To: to, Body: body });
  if (TWILIO_MESSAGING_SERVICE_SID) params.set("MessagingServiceSid", TWILIO_MESSAGING_SERVICE_SID);
  else params.set("From", TWILIO_FROM);
  const res = await fetch(
    `https://api.twilio.com/2010-04-01/Accounts/${TWILIO_ACCOUNT_SID}/Messages.json`,
    {
      method: "POST",
      headers: {
        Authorization: `Basic ${btoa(`${TWILIO_ACCOUNT_SID}:${TWILIO_AUTH_TOKEN}`)}`,
        "Content-Type": "application/x-www-form-urlencoded",
      },
      body: params,
    }
  );
  if (!res.ok) {
    console.error("[password-reset-sms] Twilio:", res.status, await res.text());
  }
  return res.ok;
}

async function findAccountByPhone(phone: string) {
  const { data: exact } = await admin
    .from("profiles")
    .select("id, role, phone")
    .eq("phone", phone)
    .maybeSingle();
  if (exact) return exact;

  const { data } = await admin
    .from("profiles")
    .select("id, role, phone")
    .not("phone", "is", null)
    .limit(5000);
  return data?.find((row) => normalizePhone(String(row.phone ?? "")) === phone) ?? null;
}

async function countSince(column: "phone" | "request_ip", value: string, seconds: number) {
  const since = new Date(Date.now() - seconds * 1000).toISOString();
  const { count } = await admin
    .from("password_reset_codes")
    .select("id", { count: "exact", head: true })
    .eq(column, value)
    .gte("created_at", since);
  return count ?? 0;
}

async function handleRequest(req: Request, phone: string) {
  if (!smsConfigured()) {
    return json({ error: "Envoi de SMS non configuré. Contactez Easy Dunya.", code: "sms_unavailable" });
  }

  const ip = clientIp(req);
  if ((await countSince("phone", phone, RESEND_DELAY_SECONDS)) > 0) {
    return json({ error: "Patientez une minute avant de redemander un code.", code: "too_soon" });
  }
  if (
    (await countSince("phone", phone, 3600)) >= MAX_PER_PHONE_PER_HOUR ||
    (await countSince("request_ip", ip, 3600)) >= MAX_PER_IP_PER_HOUR
  ) {
    return json({ error: "Trop de demandes. Réessayez dans une heure.", code: "rate_limited" });
  }

  const account = await findAccountByPhone(phone);
  const eligible = account && account.role !== "admin";
  const expiresAt = new Date(Date.now() + CODE_TTL_MINUTES * 60_000).toISOString();

  await admin
    .from("password_reset_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("phone", phone)
    .is("used_at", null);

  if (!eligible) {
    await admin.from("password_reset_codes").insert({
      phone,
      request_ip: ip,
      expires_at: expiresAt,
      used_at: new Date().toISOString(),
    });
    return json({ ok: true });
  }

  const code = generateCode();
  const { data: row, error: insertError } = await admin
    .from("password_reset_codes")
    .insert({
      user_id: account.id,
      phone,
      code_hash: await hashCode(code, phone),
      request_ip: ip,
      expires_at: expiresAt,
    })
    .select("id")
    .single();
  if (insertError || !row) {
    return json({ error: "Impossible de générer le code. Réessayez.", code: "server_error" });
  }

  const sent = await sendSms(
    toE164(phone),
    `Easy Dunya : votre code de réinitialisation est ${code}. Valable ${CODE_TTL_MINUTES} min. Ne le communiquez à personne.`
  );
  if (!sent) {
    await admin.from("password_reset_codes").delete().eq("id", row.id);
    return json({ error: "L'envoi du SMS a échoué. Réessayez plus tard.", code: "sms_failed" });
  }
  return json({ ok: true });
}

async function handleConfirm(phone: string, code: string, newPassword: string) {
  if (!/^\d{6}$/.test(code)) {
    return json({ error: "Code invalide ou expiré.", code: "invalid_code" });
  }
  if (newPassword.length < 6) {
    return json({ error: "Le mot de passe doit contenir au moins 6 caractères.", code: "weak_password" });
  }
  if (newPassword.replace(/\D/g, "").includes(phone)) {
    return json({ error: "Choisissez un mot de passe qui ne contient pas votre numéro.", code: "weak_password" });
  }

  const { data: row } = await admin
    .from("password_reset_codes")
    .select("id, user_id, code_hash, attempts")
    .eq("phone", phone)
    .is("used_at", null)
    .not("user_id", "is", null)
    .gt("expires_at", new Date().toISOString())
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!row || !row.code_hash || row.attempts >= MAX_ATTEMPTS) {
    return json({ error: "Code invalide ou expiré. Demandez un nouveau code.", code: "invalid_code" });
  }

  const matches = safeEqual(await hashCode(code, phone), row.code_hash);
  if (!matches) {
    const attempts = row.attempts + 1;
    await admin
      .from("password_reset_codes")
      .update({
        attempts,
        ...(attempts >= MAX_ATTEMPTS ? { used_at: new Date().toISOString() } : {}),
      })
      .eq("id", row.id);
    return json({ error: "Code incorrect.", code: "invalid_code", attemptsLeft: MAX_ATTEMPTS - attempts });
  }

  // Marquer le code utilisé avant de changer le mot de passe : un code ne sert qu'une fois.
  const { data: claimed } = await admin
    .from("password_reset_codes")
    .update({ used_at: new Date().toISOString() })
    .eq("id", row.id)
    .is("used_at", null)
    .select("id");
  if (!claimed?.length) {
    return json({ error: "Code invalide ou expiré. Demandez un nouveau code.", code: "invalid_code" });
  }

  const { error: updateError } = await admin.auth.admin.updateUserById(row.user_id, {
    password: newPassword,
  });
  if (updateError) {
    return json({ error: "Impossible de modifier le mot de passe. Réessayez.", code: "server_error" });
  }

  await admin.from("profiles").update({ must_change_password: false }).eq("id", row.user_id);
  await admin.rpc("notify_user", {
    p_user: row.user_id,
    p_title: "Mot de passe réinitialisé ✓",
    p_body: "Votre mot de passe a été modifié. Si ce n'est pas vous, contactez Easy Dunya.",
    p_type: "password_reset_success",
    p_data: null,
  });

  return json({ ok: true });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
  }

  let body: { action?: string; phone?: string; code?: string; newPassword?: string };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Corps JSON invalide." }, 400);
  }

  const phone = normalizePhone(body.phone ?? "");
  if (phone.length < 8 || phone.length > 15) {
    return json({ error: "Numéro de téléphone invalide.", code: "invalid_phone" });
  }

  if (body.action === "request") return handleRequest(req, phone);
  if (body.action === "confirm") {
    return handleConfirm(phone, (body.code ?? "").trim(), body.newPassword ?? "");
  }
  return json({ error: "Action inconnue." }, 400);
});
