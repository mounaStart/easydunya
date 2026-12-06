/**
 * Appels service_role uniquement.
 * On n'accepte PAS un JWT dont on décode seulement le payload :
 * il faut l'égalité stricte avec SUPABASE_SERVICE_ROLE_KEY
 * (la passerelle verify_jwt reste obligatoire en config).
 */
export function isServiceRoleBearer(req: Request, serviceRoleKey: string): boolean {
  const token = (req.headers.get("Authorization") ?? "")
    .replace(/^Bearer\s+/i, "")
    .trim();
  if (!token || !serviceRoleKey) return false;
  return token === serviceRoleKey;
}
