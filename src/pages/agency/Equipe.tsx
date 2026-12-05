import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAgency } from "../../lib/agency/useAgency";
import { resetStaffPassword, upsertStaff } from "../../lib/agency/store";
import { PERM_PRESETS } from "../../lib/agency/types";
import type { AgencyStaff } from "../../lib/agency/types";

export default function AgencyEquipe() {
  const { t } = useTranslation();
  const { staffAll, agency } = useAgency();
  const prefix = agency?.slug ?? "agence";
  const [sOpen, setSOpen] = useState(false);
  const [login, setLogin] = useState("");
  const [display, setDisplay] = useState("");
  const [preset, setPreset] = useState<keyof typeof PERM_PRESETS>("guichet_complet");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [creds, setCreds] = useState<{ name: string; login: string; password: string } | null>(null);

  async function addS(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setBusy("new");
    try {
      const r = await upsertStaff({
        name: display,
        login,
        email: "",
        role: "agent",
        perms: PERM_PRESETS[preset].perms,
        active: true,
      });
      if (r.password) setCreds({ name: display, login: r.login ?? login, password: r.password });
      setSOpen(false);
      setLogin("");
      setDisplay("");
    } catch (er) {
      setErr(er instanceof Error ? er.message : t("common.error"));
    } finally {
      setBusy(null);
    }
  }

  async function toggle(s: AgencyStaff) {
    if (!confirm(s.active ? t("agency.team.deactivateConfirm") : t("agency.team.activateConfirm"))) return;
    setErr(null);
    setBusy(s.id);
    try {
      await upsertStaff({
        id: s.id,
        name: s.name,
        login: s.login,
        email: s.email,
        role: s.role,
        perms: s.perms,
        active: !s.active,
      });
    } catch (er) {
      setErr(er instanceof Error ? er.message : t("common.error"));
    } finally {
      setBusy(null);
    }
  }

  async function newPassword(s: AgencyStaff) {
    if (!confirm(t("agency.team.newPasswordConfirm"))) return;
    setErr(null);
    setBusy(s.id);
    try {
      const r = await resetStaffPassword(s.id);
      setCreds({ name: s.name, login: r.login, password: r.password });
    } catch (er) {
      setErr(er instanceof Error ? er.message : t("common.error"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <section>
        <div className="flex justify-between mb-2">
          <h2 className="h2">{t("agency.team.title")}</h2>
          <button
            type="button"
            className="btn-primary text-sm"
            onClick={() => {
              setErr(null);
              setLogin(`${prefix}.`);
              setSOpen(true);
            }}
          >
            {t("agency.team.invite")}
          </button>
        </div>
        <p className="text-xs text-slate-500 mb-3">{t("agency.team.lead")}</p>
        {creds && (
          <div className="rounded-xl bg-emerald-50 text-emerald-900 text-sm p-3 mb-3 space-y-1">
            <p className="font-bold">{t("agency.team.credentialsTitle", { name: creds.name })}</p>
            <p>
              {t("agency.team.login")} : <strong className="select-all">{creds.login}</strong>
            </p>
            <p>
              {t("agency.team.password")} : <strong className="select-all font-mono">{creds.password}</strong>
            </p>
            <p className="text-xs">{t("agency.team.credentialsHint")}</p>
            <button type="button" className="btn-ghost text-xs" onClick={() => setCreds(null)}>
              {t("agency.close")}
            </button>
          </div>
        )}
        {err && !sOpen && <p className="text-sm text-rose-600 mb-2">{err}</p>}
        {staffAll.map((s) => (
          <div key={s.id} className="card p-3 mb-2 flex justify-between gap-2">
            <div className={s.active ? "" : "opacity-50"}>
              <div className="font-bold">
                {s.name} <span className="text-xs font-normal text-slate-400">@{s.login}</span>
              </div>
              <div className="text-xs text-slate-500">
                {s.role === "admin" ? t("agency.owner") : t("agency.employee")} · {s.perms.join(", ")}
              </div>
            </div>
            {s.role !== "admin" && (
              <div className="flex flex-col items-end gap-1">
                <button type="button" className="text-xs" disabled={busy === s.id} onClick={() => void toggle(s)}>
                  {s.active ? t("agency.team.deactivate") : t("agency.team.activate")}
                </button>
                {s.active && (
                  <button
                    type="button"
                    className="text-xs text-brand-700"
                    disabled={busy === s.id}
                    onClick={() => void newPassword(s)}
                  >
                    {t("agency.team.newPassword")}
                  </button>
                )}
              </div>
            )}
          </div>
        ))}
      </section>
      {sOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form onSubmit={(e) => void addS(e)} className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-2">
            <h2 className="h2">{t("agency.team.inviteTitle")}</h2>
            <input
              className="input"
              value={login}
              onChange={(e) => setLogin(e.target.value.toLowerCase().replace(/\s/g, ""))}
              placeholder={t("agency.team.login")}
              autoCapitalize="none"
              required
            />
            <p className="text-[11px] text-slate-500">{t("agency.team.loginHint", { prefix })}</p>
            <input className="input" value={display} onChange={(e) => setDisplay(e.target.value)} placeholder={t("agency.team.displayName")} required />
            <select className="input" value={preset} onChange={(e) => setPreset(e.target.value as typeof preset)}>
              {(Object.keys(PERM_PRESETS) as Array<keyof typeof PERM_PRESETS>).map((k) => (
                <option key={k} value={k}>{t(`agency.preset.${k}`)}</option>
              ))}
            </select>
            {err && <p className="text-sm text-rose-600">{err}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setSOpen(false)}>{t("agency.close")}</button>
              <button className="btn-primary" disabled={busy === "new"}>
                {busy === "new" ? t("agency.team.creating") : t("agency.team.invite")}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
