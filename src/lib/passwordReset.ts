import { mapAuthError } from "./authErrors";
import { supabase } from "./supabase";

export type PasswordResetResult = {
  ok?: boolean;
  error?: string;
  code?: string;
  attemptsLeft?: number;
};

async function call(body: Record<string, unknown>): Promise<PasswordResetResult> {
  const { data, error } = await supabase.functions.invoke("password-reset-sms", { body });
  if (error) {
    const raw = error.message.toLowerCase();
    if (raw.includes("failed to send") || raw.includes("not found") || raw.includes("404")) {
      return { error: "Réinitialisation par SMS indisponible pour le moment. Réessayez plus tard." };
    }
    return { error: mapAuthError(error.message) };
  }
  return (data ?? {}) as PasswordResetResult;
}

export function requestPasswordResetCode(phone: string) {
  return call({ action: "request", phone: phone.trim() });
}

export function confirmPasswordReset(phone: string, code: string, newPassword: string) {
  return call({ action: "confirm", phone: phone.trim(), code: code.trim(), newPassword });
}
