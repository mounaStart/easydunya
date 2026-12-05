// Déployer : supabase functions deploy admin-create-agency --project-ref prfmqfnaqtmyfyxqjeli
// Crée une agence et le compte de son responsable. Réservé à l'admin Easy Dunya.
import { createClient } from "npm:@supabase/supabase-js@2";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

const LOGIN_RE = /^[a-z0-9][a-z0-9._-]{1,39}$/;
const ALL_PERMS = ["vendre", "reservations", "annuler", "embarquement", "rapports"];
const PASSWORD_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

function generateTempPassword(length = 10): string {
  const bound = Math.floor(0x100000000 / PASSWORD_ALPHABET.length) * PASSWORD_ALPHABET.length;
  const buf = new Uint32Array(1);
  let out = "";
  while (out.length < length) {
    crypto.getRandomValues(buf);
    if (buf[0] < bound) out += PASSWORD_ALPHABET[buf[0] % PASSWORD_ALPHABET.length];
  }
  return out;
}

function loginToEmail(login: string): string {
  return `${login}@agence.easydunya.app`;
}

function json(body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json({ error: "Connexion admin requise." }, 401);

  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data: userData, error: userError } = await userClient.auth.getUser();
  if (userError || !userData.user) return json({ error: "Session invalide." }, 401);

  const { data: adminProfile } = await admin
    .from("profiles")
    .select("role")
    .eq("id", userData.user.id)
    .maybeSingle();
  if (adminProfile?.role !== "admin") {
    return json({ error: "Accès réservé à l'administrateur." }, 403);
  }

  let body: {
    name?: string;
    login?: string;
    adminName?: string;
    address?: string;
    city?: string;
    email?: string;
    phone?: string;
  };
  try {
    body = await req.json();
  } catch {
    return json({ error: "Corps JSON invalide." }, 400);
  }

  const name = (body.name ?? "").trim();
  const login = (body.login ?? "").trim().toLowerCase();
  const adminName = (body.adminName ?? "").trim();
  const email = (body.email ?? "").trim().toLowerCase() || null;
  const phone = (body.phone ?? "").replace(/\D/g, "").slice(-8) || null;

  if (!name) return json({ error: "Nom de l'agence requis." }, 400);
  if (!adminName) return json({ error: "Nom du responsable requis." }, 400);
  if (!LOGIN_RE.test(login)) {
    return json({
      error: "Identifiant invalide : 2 à 40 caractères, lettres minuscules, chiffres, point, tiret.",
    }, 400);
  }

  const { data: takenSlug } = await admin
    .from("agencies")
    .select("id")
    .eq("slug", login)
    .maybeSingle();
  const { data: takenLogin } = await admin
    .from("agency_staff")
    .select("id")
    .eq("login", login)
    .maybeSingle();
  if (takenSlug || takenLogin) return json({ error: "Identifiant déjà utilisé." }, 409);

  const password = generateTempPassword();
  const { data: created, error: createError } = await admin.auth.admin.createUser({
    email: loginToEmail(login),
    password,
    email_confirm: true,
    app_metadata: { kind: "agency" },
    user_metadata: { full_name: adminName, role: "agency" },
  });
  if (createError || !created.user) {
    const msg = (createError?.message ?? "").toLowerCase();
    if (msg.includes("already") || msg.includes("exists")) {
      return json({ error: "Identifiant déjà utilisé." }, 409);
    }
    return json({ error: "Impossible de créer le compte du responsable." }, 400);
  }
  const userId = created.user.id;

  // Le trigger de création de profil passager peut s'être déclenché : ce compte n'en est pas un.
  await admin.from("profiles").delete().eq("id", userId);

  const { data: agency, error: agencyError } = await admin
    .from("agencies")
    .insert({
      name,
      slug: login,
      contact: adminName,
      address: (body.address ?? "").trim(),
      city: (body.city ?? "").trim() || "Nouakchott",
      phone,
      whatsapp: phone,
      email,
      status: "approved",
    })
    .select("id")
    .single();
  if (agencyError || !agency) {
    await admin.auth.admin.deleteUser(userId);
    return json({ error: "Impossible de créer l'agence." }, 400);
  }

  const { error: staffError } = await admin.from("agency_staff").insert({
    id: userId,
    agency_id: agency.id,
    login,
    email,
    name: adminName,
    role: "admin",
    perms: ALL_PERMS,
    active: true,
    must_change_password: true,
  });
  if (staffError) {
    await admin.from("agencies").delete().eq("id", agency.id);
    await admin.auth.admin.deleteUser(userId);
    return json({ error: "Impossible de créer le responsable." }, 400);
  }

  return json({ ok: true, agencyId: agency.id, login, password });
});
