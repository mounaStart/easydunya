import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";

const SUPPORT_PHONE = "44030511";

export default function ForgotPassword() {
  const { t } = useTranslation();

  return (
    <div className="page max-w-md">
      <div className="card p-6 sm:p-8">
        <h1 className="h1 mb-1">{t("auth.forgotPasswordTitle")}</h1>
        <p className="muted mb-6">{t("auth.forgotPasswordHint")}</p>

        <div className="space-y-3">
          <a
            href={`https://wa.me/222${SUPPORT_PHONE}`}
            target="_blank"
            rel="noopener noreferrer"
            className="btn-primary w-full inline-flex"
          >
            {t("auth.forgotPasswordWhatsapp")}
          </a>
          <a href={`tel:+222${SUPPORT_PHONE}`} className="btn-secondary w-full inline-flex">
            {t("auth.forgotPasswordCall")}
          </a>
        </div>

        <p className="muted text-center mt-5">
          <Link to="/login" className="text-brand-700 font-semibold">
            ← {t("auth.signIn")}
          </Link>
        </p>
      </div>
    </div>
  );
}
