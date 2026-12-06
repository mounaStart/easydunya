/** Origins autorisés pour les Edge Functions exposées au navigateur. */
const ALLOWED = new Set([
  "https://easydunya.netlify.app",
  "http://localhost:5173",
  "http://localhost:4173",
  "http://127.0.0.1:5173",
  "capacitor://localhost",
  "http://localhost",
]);

export function corsHeaders(req: Request): Record<string, string> {
  const origin = req.headers.get("Origin") ?? "";
  const allow = ALLOWED.has(origin) ? origin : "https://easydunya.netlify.app";
  return {
    "Access-Control-Allow-Origin": allow,
    "Access-Control-Allow-Headers":
      "authorization, x-client-info, apikey, content-type",
    "Vary": "Origin",
  };
}

export function corsPreflight(req: Request): Response {
  return new Response("ok", { headers: corsHeaders(req) });
}
