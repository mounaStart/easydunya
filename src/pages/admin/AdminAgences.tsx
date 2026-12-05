import { useCallback, useEffect, useState, type FormEvent } from "react";
import {
  createAgencyByEasyDunya,
  loadPlatformAgencies,
  resetStaffPasswordByEasyDunya,
  setAgencyStatus,
  type PlatformAgencyData,
} from "../../lib/agency/store";

export default function AdminAgences() {
  const [data, setData] = useState<PlatformAgencyData>({ agencies: [], staff: [] });
  const [loadErr, setLoadErr] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [login, setLogin] = useState("");
  const [adminName, setAdminName] = useState("");
  const [email, setEmail] = useState("");
  const [phone, setPhone] = useState("");
  const [address, setAddress] = useState("");
  const [city, setCity] = useState("Nouakchott");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [created, setCreated] = useState<{ title: string; login: string; password: string } | null>(null);

  const reload = useCallback(async () => {
    try {
      setData(await loadPlatformAgencies());
      setLoadErr(null);
    } catch (e) {
      setLoadErr(e instanceof Error ? e.message : "Erreur de chargement.");
    }
  }, []);

  useEffect(() => {
    void reload();
  }, [reload]);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    setCreated(null);
    setBusy("create");
    try {
      const r = await createAgencyByEasyDunya({ name, address, city, email, login, adminName, phone });
      if (r.error || !r.password) setErr(r.error ?? "Création impossible.");
      else {
        setCreated({ title: `Agence ${name} créée et activée.`, login: r.login ?? login, password: r.password });
        setName("");
        setLogin("");
        setAdminName("");
        setEmail("");
        setPhone("");
        setAddress("");
        await reload();
      }
    } finally {
      setBusy(null);
    }
  }

  async function changeStatus(id: string, status: "approved" | "suspended") {
    setErr(null);
    setBusy(id);
    try {
      await setAgencyStatus(id, status);
      await reload();
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erreur.");
    } finally {
      setBusy(null);
    }
  }

  async function resetOwner(staffId: string, agencyName: string) {
    if (!confirm(`Générer un nouveau mot de passe temporaire pour le responsable de ${agencyName} ?`)) return;
    setErr(null);
    setBusy(staffId);
    try {
      const r = await resetStaffPasswordByEasyDunya(staffId);
      setCreated({ title: `Nouveau mot de passe pour ${agencyName}.`, login: r.login, password: r.password });
    } catch (e) {
      setErr(e instanceof Error ? e.message : "Erreur.");
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <form onSubmit={(e) => void submit(e)} className="space-y-3 max-w-md">
        <div>
          <h3 className="font-bold text-lg">Créer une agence</h3>
          <p className="text-xs text-slate-500 mt-1">
            L’agence est active tout de suite. Un mot de passe temporaire est généré : remettez-le au
            responsable avec son identifiant. Il devra le changer à sa première connexion.
          </p>
        </div>
        <input className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Nom de l'agence" required />
        <input className="input" value={adminName} onChange={(e) => setAdminName(e.target.value)} placeholder="Nom du responsable" required />
        <input
          className="input"
          value={login}
          onChange={(e) => setLogin(e.target.value.toLowerCase().replace(/\s/g, ""))}
          placeholder="Identifiant de connexion (ex. sahel)"
          autoCapitalize="none"
          pattern="[a-z0-9][a-z0-9._\-]{1,39}"
          title="Lettres minuscules, chiffres, point ou tiret (2 à 40 caractères)"
          required
        />
        <input className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="E-mail (facultatif)" />
        <input
          className="input"
          inputMode="numeric"
          maxLength={8}
          value={phone}
          onChange={(e) => setPhone(e.target.value.replace(/\D/g, "").slice(0, 8))}
          placeholder="Téléphone 8 chiffres"
        />
        <input className="input" value={address} onChange={(e) => setAddress(e.target.value)} placeholder="Adresse / gare" required />
        <input className="input" value={city} onChange={(e) => setCity(e.target.value)} placeholder="Ville" />
        {err && <p className="text-sm text-rose-600">{err}</p>}
        {created && (
          <div className="rounded-xl bg-emerald-50 text-emerald-900 text-sm p-3 space-y-1">
            <p className="font-bold">{created.title}</p>
            <p>
              Identifiant : <strong className="select-all">{created.login}</strong>
            </p>
            <p>
              Mot de passe temporaire : <strong className="select-all font-mono">{created.password}</strong>
            </p>
            <p className="text-xs">
              Notez-le maintenant : il ne sera plus affiché. Le responsable se connecte sur la page Connexion avec
              cet identifiant (pas un numéro de téléphone).
            </p>
          </div>
        )}
        <button className="btn-primary" disabled={busy === "create"}>
          {busy === "create" ? "Création…" : "Créer l'agence"}
        </button>
      </form>

      <section>
        <h3 className="font-bold mb-2">Agences</h3>
        {loadErr && <p className="text-sm text-rose-600 mb-2">{loadErr}</p>}
        {!loadErr && data.agencies.length === 0 && <p className="text-sm text-slate-500">Aucune agence.</p>}
        <div className="space-y-2">
          {data.agencies.map((a) => {
            const owner = data.staff.find((s) => s.agencyId === a.id && s.role === "admin");
            const team = data.staff.filter((s) => s.agencyId === a.id).length;
            return (
              <div key={a.id} className="flex flex-wrap items-center justify-between gap-2 border border-slate-100 rounded-xl p-3">
                <div>
                  <div className="font-bold">{a.name}</div>
                  <div className="text-xs text-slate-500">
                    {a.slug} · {a.city} · {a.status}
                    {a.phone ? ` · ${a.phone}` : ""} · {team} compte{team > 1 ? "s" : ""}
                  </div>
                  {owner && (
                    <div className="text-xs text-slate-400">
                      Responsable : {owner.name} (@{owner.login})
                      {owner.mustChangePassword ? " · mot de passe temporaire" : ""}
                    </div>
                  )}
                </div>
                <div className="flex flex-wrap gap-2">
                  {owner && (
                    <button
                      type="button"
                      className="btn-ghost text-xs"
                      disabled={busy === owner.id}
                      onClick={() => void resetOwner(owner.id, a.name)}
                    >
                      Nouveau mot de passe
                    </button>
                  )}
                  {a.status !== "approved" && (
                    <button
                      type="button"
                      className="btn-primary text-xs"
                      disabled={busy === a.id}
                      onClick={() => void changeStatus(a.id, "approved")}
                    >
                      Approuver
                    </button>
                  )}
                  {a.status !== "suspended" && (
                    <button
                      type="button"
                      className="btn-ghost text-xs text-rose-700"
                      disabled={busy === a.id}
                      onClick={() => void changeStatus(a.id, "suspended")}
                    >
                      Suspendre
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
