import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgency } from "../../lib/agency/useAgency";
import { saveAgencyProfile } from "../../lib/agency/store";

export default function AgencyParametres() {
  const { t } = useTranslation();
  const { agency } = useAgency();
  const [cancelHours, setCancelHours] = useState(agency?.cancelHours ?? 6);
  const [cancelFee, setCancelFee] = useState(agency?.cancelFee ?? 10);
  const [msg, setMsg] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  if (!agency) return null;

  return (
    <div className="space-y-6 max-w-lg">
      <section className="card p-4 space-y-3">
        <h2 className="h2">{t("agency.settings.agency")}</h2>
        <div className="text-sm">
          {agency.name} · {agency.slug.toUpperCase()}
        </div>
        <div className="text-xs text-slate-500">
          {agency.address} · {agency.phone}
        </div>
      </section>
      <section className="card p-4 space-y-3">
        <h2 className="h2">{t("agency.settings.cancelTitle")}</h2>
        <label className="text-sm">
          {t("agency.settings.hoursBefore")}
          <input
            className="input mt-1"
            type="number"
            min={0}
            value={cancelHours}
            onChange={(e) => setCancelHours(Number(e.target.value))}
          />
        </label>
        <label className="text-sm">
          {t("agency.settings.feePercent")}
          <input
            className="input mt-1"
            type="number"
            min={0}
            max={100}
            value={cancelFee}
            onChange={(e) => setCancelFee(Number(e.target.value))}
          />
        </label>
        <button
          type="button"
          className="btn-primary"
          disabled={saving}
          onClick={async () => {
            setMsg(null);
            setErr(null);
            setSaving(true);
            try {
              await saveAgencyProfile({ cancelHours, cancelFee });
              setMsg(t("agency.settings.saved"));
            } catch (e) {
              setErr(e instanceof Error ? e.message : t("common.error"));
            } finally {
              setSaving(false);
            }
          }}
        >
          {t("common.save")}
        </button>
        {msg && <p className="text-sm text-emerald-700">{msg}</p>}
        {err && <p className="text-sm text-rose-600">{err}</p>}
      </section>
    </div>
  );
}
