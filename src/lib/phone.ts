// Connexion par téléphone (+ mot de passe). Supabase stocke un identifiant interne
// invisible (jamais saisi par l'utilisateur) — seul l'admin peut se connecter par email.

export function normalizePhone(raw: string): string {
  let digits = (raw || "").replace(/\D/g, "");
  // Mauritanie (+222) : accepter 20986280 ou +22220986280 → même identifiant
  if (digits.startsWith("222") && digits.length === 11) {
    digits = digits.slice(3);
  }
  return digits;
}

export function phoneToEmail(raw: string): string {
  const digits = normalizePhone(raw);
  return `${digits}@phone.easydunya.app`;
}

export function isValidPhone(raw: string): boolean {
  const digits = normalizePhone(raw);
  return digits.length >= 8 && digits.length <= 15;
}

// Sans 0/O, 1/I/L : le mot de passe est souvent dicté par téléphone.
const TEMP_PASSWORD_ALPHABET = "ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789";

/** Mot de passe temporaire aléatoire (à changer à la première connexion). */
export function generateTempPassword(length = 10): string {
  const n = TEMP_PASSWORD_ALPHABET.length;
  const bound = Math.floor(0x100000000 / n) * n;
  const buf = new Uint32Array(1);
  let out = "";
  while (out.length < length) {
    crypto.getRandomValues(buf);
    if (buf[0] < bound) out += TEMP_PASSWORD_ALPHABET[buf[0] % n];
  }
  return out;
}
