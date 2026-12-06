// =====================================================================
// Edge Function: directions
// Proxy Google Directions API (distance routière identique à Google Maps).
//
// Secret requis : GOOGLE_MAPS_API_KEY
// Déployer : supabase functions deploy directions --project-ref prfmqfnaqtmyfyxqjeli
// =====================================================================
import { createClient } from "npm:@supabase/supabase-js@2";
import { corsHeaders, corsPreflight } from "../_shared/cors.ts";

const GOOGLE_MAPS_API_KEY = Deno.env.get("GOOGLE_MAPS_API_KEY") ?? "";
const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? "";
const SERVICE_ROLE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";

const admin = createClient(SUPABASE_URL, SERVICE_ROLE_KEY, {
  auth: { persistSession: false },
});

function json(req: Request, body: Record<string, unknown>, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders(req), "Content-Type": "application/json" },
  });
}

function isValidCoord(n: unknown): n is number {
  return typeof n === "number" && Number.isFinite(n);
}

function isValidPoint(p: unknown): p is { lat: number; lng: number } {
  if (!p || typeof p !== "object") return false;
  const pt = p as { lat?: unknown; lng?: unknown };
  return isValidCoord(pt.lat) && isValidCoord(pt.lng);
}

/** Mauritanie + marge frontalière (anti-abuse quota Google). */
function inServiceArea(lat: number, lng: number): boolean {
  return lat >= 14.5 && lat <= 28.0 && lng >= -18.0 && lng <= -4.0;
}

function authenticatedSub(req: Request): string | null {
  const token = (req.headers.get("Authorization") ?? "").replace(/^Bearer\s+/i, "").trim();
  if (!token) return null;
  try {
    const part = token.split(".")[1] ?? "";
    const payload = JSON.parse(atob(part.replace(/-/g, "+").replace(/_/g, "/")));
    if (payload?.role === "authenticated" && typeof payload?.sub === "string" && payload.sub.length > 0) {
      return payload.sub as string;
    }
  } catch {
    /* ignore */
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return corsPreflight(req);
  if (req.method !== "POST") {
    return new Response("Method Not Allowed", { status: 405, headers: corsHeaders(req) });
  }

  const uid = authenticatedSub(req);
  if (!uid) {
    return json(req, { error: "Connexion requise." }, 401);
  }

  if (!GOOGLE_MAPS_API_KEY) {
    return json(req, { error: "GOOGLE_MAPS_API_KEY non configurée sur Supabase." }, 503);
  }

  const { error: limitError } = await admin.rpc("check_directions_rate_limit", {
    p_uid: uid,
  });
  if (limitError) {
    if (limitError.code === "PT429" || limitError.message?.startsWith("Trop d")) {
      return json(req, { error: limitError.message, code: "rate_limited" }, 429);
    }
    return json(req, { error: "Service itinéraires temporairement indisponible." }, 503);
  }

  let body: { from?: unknown; to?: unknown };
  try {
    body = await req.json();
  } catch {
    return json(req, { error: "Corps JSON invalide." }, 400);
  }

  if (!isValidPoint(body.from) || !isValidPoint(body.to)) {
    return json(req, { error: "Coordonnées from/to invalides." }, 400);
  }

  const { from, to } = body;
  if (!inServiceArea(from.lat, from.lng) || !inServiceArea(to.lat, to.lng)) {
    return json(req, { error: "Itinéraire hors zone de service." }, 400);
  }

  const url = new URL("https://maps.googleapis.com/maps/api/directions/json");
  url.searchParams.set("origin", `${from.lat},${from.lng}`);
  url.searchParams.set("destination", `${to.lat},${to.lng}`);
  url.searchParams.set("mode", "driving");
  url.searchParams.set("region", "mr");
  url.searchParams.set("language", "fr");
  url.searchParams.set("key", GOOGLE_MAPS_API_KEY);

  let googleData: {
    status?: string;
    error_message?: string;
    routes?: Array<{
      overview_polyline?: { points?: string };
      legs?: Array<{
        distance?: { value?: number };
        duration?: { value?: number };
      }>;
    }>;
  };

  try {
    const res = await fetch(url.toString());
    googleData = await res.json();
  } catch (e) {
    const msg = e instanceof Error ? e.message : "Erreur réseau";
    return json(req, { error: msg }, 502);
  }

  if (googleData.status !== "OK" || !googleData.routes?.[0]) {
    return json(
      req,
      {
        error: googleData.error_message ?? googleData.status ?? "Directions indisponibles",
        status: googleData.status ?? "UNKNOWN",
      },
      502
    );
  }

  const route = googleData.routes[0];
  const leg = route.legs?.[0];
  const polyline = route.overview_polyline?.points ?? "";
  const distanceM = leg?.distance?.value;
  const durationS = leg?.duration?.value;

  if (!isValidCoord(distanceM) || !polyline) {
    return json(req, { error: "Réponse Google Directions incomplète." }, 502);
  }

  return json(req, {
    distanceM,
    durationS: isValidCoord(durationS) ? durationS : 0,
    polyline,
    provider: "google",
  });
});
