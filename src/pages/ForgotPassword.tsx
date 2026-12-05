import { useEffect, useState, type FormEvent } from "react";
import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import PasswordInput from "../components/PasswordInput";
import { isValidPhone } from "../lib/phone";
import { confirmPasswordReset, requestPasswordResetCode } from "../lib/passwordReset";

const SUPPORT_PHONE = "44030511";
const RESEND_SECONDS = 60;

type Step = "phone" | "code" | "done";

export default function ForgotPassword() {
  const { t } = useTranslation();

  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("");
  const [code, setCode] = useState("");
  const [password, setPassword] = useState("");
  const [confirm, setConfirm] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [resendIn, setResendIn] = useState(0);

  useEffect(() => {
    if (resendIn <= 0) return;
    const id = window.setTimeout(() => setResendIn((s) => s - 1), 1000);
    return () => window.clearTimeout(id);
  }, [resendIn]);

  async function sendCode() {
    setError(null);
    if (!isValidPhone(phone)) {
      setError(t("auth.resetErrPhone"));
      return;
    }
    setLoading(true);
    const res = await requestPasswordResetCode(phone);
    setLoading(false);
    if (res.error) {
      setError(res.error);
      return;
    }
    setCode("");
    setStep("code");
    setResendIn(RESEND_SECONDS);
  }

  async function handlePhoneSubmit(e: FormEvent) {
    e.preventDefault();
    await sendCode();
  }

  async function handleCodeSubmit(e: FormEvent) {
    e.preventDefault();
    setError(null);
    if (!/^\d{6}$/.test(code.trim())) {
      setError(t("auth.resetErrCode"));
      return;
    }
    if (password.length < 6) {
      setError(t("auth.resetErrPasswordLength"));
      return;
    }
    if (password !== confirm) {
      setError(t("auth.resetErrPasswordMatch"));
      return;
    }
    setLoading(true);
    const res = await confirmPasswordReset(phone, code, password);
    setLoading(false);
    if (res.error) {
      setError(
        typeof res.attemptsLeft === "number"
          ? `${res.error} ${t("auth.resetAttemptsLeft", { count: res.attemptsLeft })}`
          : res.error
      );
      return;
    }
    setStep("done");
  }

  return (
    <div className="page max-w-md">
      <div className="card p-6 sm:p-8">
        <h1 className="h1 mb-1">{t("auth.forgotPasswordTitle")}</h1>

        {step === "done" ? (
          <div className="space-y-4 text-center mt-4">
            <p className="text-emerald-700 bg-emerald-50 rounded-xl px-4 py-3 text-sm">
              {t("auth.forgotPasswordSuccess")}
            </p>
            <Link to="/login" className="btn-primary w-full inline-flex">
              {t("auth.signIn")}
            </Link>
          </div>
        ) : step === "phone" ? (
          <>
            <p className="muted mb-6">{t("auth.forgotPasswordHint")}</p>
            <form onSubmit={handlePhoneSubmit} className="space-y-4">
              <div>
                <label className="label">{t("common.phone")}</label>
                <input
                  type="tel"
                  required
                  inputMode="tel"
                  autoComplete="tel"
                  placeholder="+222…"
                  className="input"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                />
              </div>
              {error && (
                <p className="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">{error}</p>
              )}
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? t("common.loading") : t("auth.resetSendCode")}
              </button>
            </form>
          </>
        ) : (
          <>
            <p className="muted mb-6">{t("auth.resetCodeSent", { phone })}</p>
            <form onSubmit={handleCodeSubmit} className="space-y-4">
              <div>
                <label className="label">{t("auth.resetCodeLabel")}</label>
                <input
                  required
                  inputMode="numeric"
                  autoComplete="one-time-code"
                  maxLength={6}
                  placeholder="123456"
                  className="input font-mono tracking-[0.4em] text-center text-lg"
                  value={code}
                  onChange={(e) => setCode(e.target.value.replace(/\D/g, "").slice(0, 6))}
                />
              </div>
              <div>
                <label className="label">{t("auth.newPassword")}</label>
                <PasswordInput
                  required
                  autoComplete="new-password"
                  value={password}
                  onChange={setPassword}
                />
              </div>
              <div>
                <label className="label">{t("auth.confirmPassword")}</label>
                <PasswordInput
                  required
                  autoComplete="new-password"
                  value={confirm}
                  onChange={setConfirm}
                />
              </div>
              {error && (
                <p className="text-sm text-rose-600 bg-rose-50 px-3 py-2 rounded-lg">{error}</p>
              )}
              <button type="submit" disabled={loading} className="btn-primary w-full">
                {loading ? t("common.loading") : t("auth.resetPassword")}
              </button>
              <div className="flex items-center justify-between text-sm">
                <button
                  type="button"
                  className="text-slate-500"
                  onClick={() => {
                    setStep("phone");
                    setError(null);
                  }}
                >
                  ← {t("auth.resetChangePhone")}
                </button>
                <button
                  type="button"
                  disabled={resendIn > 0 || loading}
                  className="text-brand-700 font-semibold disabled:text-slate-400"
                  onClick={() => void sendCode()}
                >
                  {resendIn > 0
                    ? t("auth.resetResendIn", { seconds: resendIn })
                    : t("auth.resetResend")}
                </button>
              </div>
            </form>
          </>
        )}

        {step !== "done" && (
          <p className="text-xs text-slate-500 text-center mt-5">
            {t("auth.resetNoSms")}{" "}
            <a
              href={`https://wa.me/222${SUPPORT_PHONE}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-brand-700 font-semibold"
            >
              WhatsApp {SUPPORT_PHONE}
            </a>
          </p>
        )}

        <p className="muted text-center mt-4">
          <Link to="/login" className="text-brand-700 font-semibold">
            ← {t("auth.signIn")}
          </Link>
        </p>
      </div>
    </div>
  );
}
