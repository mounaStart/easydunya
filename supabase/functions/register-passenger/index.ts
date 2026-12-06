// =====================================================================
// Edge Function: register-passenger
// Inscription passager via API Admin (contourne la validation DNS stricte
// de auth.signUp sur les emails synthétiques @phone.easydunya.app).
//
// Déployer : supabase functions deploy register-passenger --project-ref prfmqfnaqtmyfyxqjeli
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, corsPreflight } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

function normalizePhone(raw: string): string {
  let digits = (raw || "").replace(/\D/g, "");
  if (digits.startsWith("222") && digits.length === 11) digits = digits.slice(3);
  return digits;
}

function phoneToEmail(raw: string): string {
  return `${normalizePhone(raw)}@phone.easydunya.app`;
}

function json(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

function isPredictablePassword(password: string, phone: string): boolean {
  const digits = password.replace(/\D/g, "");
  if (phone && digits.includes(phone)) return true;
  if (phone.length >= 4 && password.toLowerCase().includes(phone.slice(-4))) return true;
  return false;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return corsPreflight(req);
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders(req) });
  }

  let body: { fullName?: string; phone?: string; password?: string };
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Corps JSON invalide." }, 400);
  }

  const fullName = (body.fullName ?? "").trim();
  const phone = normalizePhone(body.phone ?? "");
  const password = body.password ?? "";

  if (!fullName) return json(req, { error: "Nom complet requis." }, 400);
  if (phone.length < 8 || phone.length > 15) {
    return json(req, { error: "Numéro de téléphone invalide." }, 400);
  }
  if (password.length < 8) {
    return json(req, { error: "Le mot de passe doit contenir au moins 8 caractères." }, 400);
  }
  if (isPredictablePassword(password, phone)) {
    return json(req, { error: "Choisissez un mot de passe qui ne contient pas votre numéro." }, 400);
  }

  const clientIp =
    req.headers.get("cf-connecting-ip") ??
    req.headers.get("x-real-ip") ??
    "";
  if (!clientIp) {
    return json(req, { error: "Inscription temporairement indisponible." }, 503);
  }
  {
    const { error: limitError } = await admin.rpc("check_signup_rate_limit", {
      p_ip: clientIp,
    });
    if (limitError) {
      if (limitError.code === "PT429" || limitError.message?.startsWith("Trop d")) {
        return json(req, { error: limitError.message, code: "rate_limited" }, 429);
      }
      return json(req, { error: "Inscription temporairement indisponible." }, 503);
    }
  }

  const { data: taken, error: rpcError } = await admin.rpc("is_phone_taken", {
    p_phone: phone,
  });
  if (rpcError) {
    return json(req, { error: "Inscription temporairement indisponible." }, 503);
  }
  if (taken === true) {
    return json(req, { error: "Ce numéro de téléphone est déjà utilisé." }, 409);
  }

  const email = phoneToEmail(phone);
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email,
    password,
    email_confirm: true,
    user_metadata: {
      full_name: fullName,
      phone,
      role: "passenger",
    },
  });

  if (createError) {
    const msg = createError.message.toLowerCase();
    if (msg.includes("already") || msg.includes("exists")) {
      return json(req, { error: "Ce numéro de téléphone est déjà utilisé." }, 409);
    }
    return json(req, { error: "Impossible de créer le compte avec ce numéro." }, 400);
  }

  const userId = created.user?.id;
  if (!userId) {
    return json(req, { error: "Impossible de créer le compte avec ce numéro." }, 500);
  }

  const { error: claimError } = await admin.rpc("register_phone_claim", {
    p_phone: phone,
    p_user_id: userId,
  });
  if (claimError) {
    await admin.auth.admin.deleteUser(userId);
    return json(req, { error: "Ce numéro de téléphone est déjà utilisé." }, 409);
  }

  const { error: profileError } = await admin.from("profiles").upsert(
    {
      id: userId,
      role: "passenger",
      full_name: fullName,
      phone,
    },
    { onConflict: "id" }
  );
  if (profileError) {
    console.error("[register-passenger] profile upsert:", profileError.message);
  }

  return json(req, { ok: true });
});
