import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAgency } from "../../lib/agency/useAgency";
import { upsertStaff } from "../../lib/agency/store";
import { PERM_PRESETS } from "../../lib/agency/types";

export default function AgencyEquipe() {
  const { t } = useTranslation();
  const { staffAll } = useAgency();
  const [sOpen, setSOpen] = useState(false);
  const [login, setLogin] = useState("");
  const [display, setDisplay] = useState("");
  const [preset, setPreset] = useState<keyof typeof PERM_PRESETS>("guichet_complet");
  const [pass, setPass] = useState("demo1234");
  const [err, setErr] = useState<string | null>(null);

  function addS(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    try {
      upsertStaff({
        name: display,
        login,
        email: `${login.trim().toLowerCase()}@agence.local`,
        password: pass,
        role: "agent",
        pointId: "principal",
        perms: PERM_PRESETS[preset].perms,
        active: true,
      });
      setSOpen(false);
    } catch (er) {
      setErr(er instanceof Error ? er.message : t("common.error"));
    }
  }

  return (
    <div className="space-y-6">
      <section>
        <div className="flex justify-between mb-2">
          <h2 className="h2">{t("agency.team.title")}</h2>
          <button type="button" className="btn-primary text-sm" onClick={() => setSOpen(true)}>
            {t("agency.team.invite")}
          </button>
        </div>
        <p className="text-xs text-slate-500 mb-3">{t("agency.team.lead")}</p>
        {staffAll.map((s) => (
          <div key={s.id} className="card p-3 mb-2 flex justify-between">
            <div>
              <div className="font-bold">
                {s.name} <span className="text-xs font-normal text-slate-400">@{s.login}</span>
              </div>
              <div className="text-xs text-slate-500">
                {s.role === "admin" ? t("agency.owner") : t("agency.employee")} · {s.perms.join(", ")}
              </div>
            </div>
            {s.role !== "admin" && (
              <button
                type="button"
                className="text-xs"
                onClick={() => {
                  if (!confirm(s.active ? t("agency.team.deactivateConfirm") : t("agency.team.activateConfirm"))) return;
                  upsertStaff({
                    id: s.id,
                    name: s.name,
                    login: s.login,
                    email: s.email,
                    role: s.role,
                    pointId: "principal",
                    perms: s.perms,
                    active: !s.active,
                  });
                }}
              >
                {s.active ? t("agency.team.deactivate") : t("agency.team.activate")}
              </button>
            )}
          </div>
        ))}
      </section>
      {sOpen && (
        <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-4">
          <form onSubmit={addS} className="bg-white rounded-2xl p-5 w-full max-w-sm space-y-2">
            <h2 className="h2">{t("agency.team.inviteTitle")}</h2>
            <input className="input" value={login} onChange={(e) => setLogin(e.target.value)} placeholder={t("agency.team.login")} required />
            <input className="input" value={display} onChange={(e) => setDisplay(e.target.value)} placeholder={t("agency.team.displayName")} required />
            <input className="input" type="password" value={pass} onChange={(e) => setPass(e.target.value)} />
            <select className="input" value={preset} onChange={(e) => setPreset(e.target.value as typeof preset)}>
              {(Object.keys(PERM_PRESETS) as Array<keyof typeof PERM_PRESETS>).map((k) => (
                <option key={k} value={k}>{t(`agency.preset.${k}`)}</option>
              ))}
            </select>
            {err && <p className="text-sm text-rose-600">{err}</p>}
            <div className="flex justify-end gap-2">
              <button type="button" className="btn-ghost" onClick={() => setSOpen(false)}>{t("agency.close")}</button>
              <button className="btn-primary">{t("agency.team.invite")}</button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
