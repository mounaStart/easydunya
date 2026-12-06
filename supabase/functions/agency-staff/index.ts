// Déployer : supabase functions deploy agency-staff --project-ref prfmqfnaqtmyfyxqjeli
// Gestion des comptes employés d'une agence : création, modification,
// nouveau mot de passe. Appelant : responsable de l'agence ou admin Easy Dunya.
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, corsPreflight } from "../_shared/cors.ts";

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY") ?? "";

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});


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

function json(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

function cleanPerms(role: string, perms: unknown): string[] {
  if (role === "admin") return ALL_PERMS;
  if (!Array.isArray(perms)) return [];
  return ALL_PERMS.filter((p) => perms.includes(p));
}

type Caller =
  | { kind: "platform" }
  | { kind: "agency"; id: string; agencyId: string };

async function resolveCaller(authHeader: string): Promise<Caller | null> {
  const userClient = createClient(SUPABASE_URL, ANON_KEY, {
    global: { headers: { Authorization: authHeader } },
    auth: { persistSession: false },
  });
  const { data, error } = await userClient.auth.getUser();
  if (error || !data.user) return null;
  const uid = data.user.id;

  const { data: profile } = await admin
    .from("profiles")
    .select("role")
    .eq("id", uid)
    .maybeSingle();
  if (profile?.role === "admin") return { kind: "platform" };

  const { data: staff } = await admin
    .from("agency_staff")
    .select("id, agency_id, role, active, agencies!inner(status)")
    .eq("id", uid)
    .maybeSingle();
  const agencyStatus = (staff?.agencies as { status?: string } | null)?.status;
  if (staff && staff.active && staff.role === "admin" && agencyStatus === "approved") {
    return { kind: "agency", id: staff.id, agencyId: staff.agency_id };
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return corsPreflight(req);
  }
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders(req) });
  }

  const authHeader = req.headers.get("Authorization");
  if (!authHeader) return json(req, { error: "Connexion requise." }, 401);
  const caller = await resolveCaller(authHeader);
  if (!caller) return json(req, { error: "Réservé au responsable de l'agence." }, 403);

  let body: {
    action?: string;
    id?: string;
    agencyId?: string;
    name?: string;
    login?: string;
    email?: string;
    role?: string;
    perms?: unknown;
    active?: boolean;
  };
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Corps JSON invalide." }, 400);
  }

  if (body.action === "create") {
    const agencyId = caller.kind === "agency" ? caller.agencyId : (body.agencyId ?? "");
    const name = (body.name ?? "").trim();
    const login = (body.login ?? "").trim().toLowerCase();
    const role = body.role === "admin" ? "admin" : "agent";
    if (!agencyId) return json(req, { error: "Agence requise." }, 400);
    if (!name) return json(req, { error: "Nom requis." }, 400);
    if (!LOGIN_RE.test(login)) {
      return json(req, {
        error: "Identifiant invalide : 2 à 40 caractères, lettres minuscules, chiffres, point, tiret.",
      }, 400);
    }
    const { data: agency } = await admin
      .from("agencies")
      .select("id")
      .eq("id", agencyId)
      .maybeSingle();
    if (!agency) return json(req, { error: "Agence introuvable." }, 404);
    const { data: taken } = await admin
      .from("agency_staff")
      .select("id")
      .eq("login", login)
      .maybeSingle();
    if (taken) return json(req, { error: "Identifiant déjà utilisé." }, 409);

    const password = generateTempPassword();
    const { data: created, error: createError } = await admin.auth.admin.createUser({
      email: `${login}@agence.easydunya.app`,
      password,
      email_confirm: true,
      app_metadata: { kind: "agency" },
      user_metadata: { full_name: name, role: "agency" },
    });
    if (createError || !created.user) {
      const msg = (createError?.message ?? "").toLowerCase();
      if (msg.includes("already") || msg.includes("exists")) {
        return json(req, { error: "Identifiant déjà utilisé." }, 409);
      }
      return json(req, { error: "Impossible de créer le compte." }, 400);
    }
    const userId = created.user.id;
    await admin.from("profiles").delete().eq("id", userId);

    const { error: staffError } = await admin.from("agency_staff").insert({
      id: userId,
      agency_id: agencyId,
      login,
      email: (body.email ?? "").trim().toLowerCase() || null,
      name,
      role,
      perms: cleanPerms(role, body.perms),
      active: body.active !== false,
      must_change_password: true,
    });
    if (staffError) {
      await admin.auth.admin.deleteUser(userId);
      return json(req, { error: "Impossible de créer l'employé." }, 400);
    }
    return json(req, { ok: true, id: userId, login, password });
  }

  if (body.action !== "update" && body.action !== "reset_password") {
    return json(req, { error: "Action inconnue." }, 400);
  }

  const { data: target } = await admin
    .from("agency_staff")
    .select("id, agency_id, role, active, login, perms")
    .eq("id", body.id ?? "")
    .maybeSingle();
  if (!target || (caller.kind === "agency" && target.agency_id !== caller.agencyId)) {
    return json(req, { error: "Employé introuvable." }, 404);
  }

  if (body.action === "reset_password") {
    const password = generateTempPassword();
    const { error } = await admin.auth.admin.updateUserById(target.id, { password });
    if (error) return json(req, { error: "Impossible de changer le mot de passe." }, 400);
    await admin.from("agency_staff").update({ must_change_password: true }).eq("id", target.id);
    return json(req, { ok: true, login: target.login, password });
  }

  const role = body.role === "admin" ? "admin" : body.role === "agent" ? "agent" : target.role;
  const active = typeof body.active === "boolean" ? body.active : target.active;
  if (caller.kind === "agency" && target.id === caller.id && (role !== "admin" || !active)) {
    return json(req, { error: "Vous ne pouvez pas retirer vos propres droits de responsable." }, 400);
  }
  const patch: Record<string, unknown> = {
    role,
    active,
    perms: cleanPerms(role, body.perms === undefined ? target.perms : body.perms),
  };
  const name = (body.name ?? "").trim();
  if (name) patch.name = name;
  if (typeof body.email === "string") patch.email = body.email.trim().toLowerCase() || null;

  const { error: updError } = await admin.from("agency_staff").update(patch).eq("id", target.id);
  if (updError) return json(req, { error: "Impossible de modifier l'employé." }, 400);

  // Un compte désactivé ne doit plus pouvoir se reconnecter.
  await admin.auth.admin.updateUserById(target.id, {
    ban_duration: active ? "none" : "876000h",
  });
  return json(req, { ok: true });
});
