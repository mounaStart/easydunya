import { useState, type FormEvent } from "react";
import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAgency } from "../../lib/agency/useAgency";
import { hasPerm } from "../../lib/agency/rules";
import { changeAgencyPassword, logoutAgency } from "../../lib/agency/store";
import PasswordInput from "../../components/PasswordInput";
import { cn } from "../../lib/utils";

export default function AgencyLayout() {
  const { t } = useTranslation();
  const { staff, agency, loading } = useAgency();
  const location = useLocation();
  const navigate = useNavigate();
  if (loading && !staff) {
    return (
      <div className="page max-w-lg">
        <div className="card p-6 text-center text-slate-500">{t("agency.loading")}</div>
      </div>
    );
  }
  if (!staff || !agency) {
    return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  }
  if (agency.status !== "approved") {
    return (
      <div className="page max-w-lg">
        <div className="card p-6 text-center">{t("agency.inactive")}</div>
      </div>
    );
  }
  if (staff.mustChangePassword) {
    return <ForcePasswordChange onLogout={() => void logoutAgency().then(() => navigate("/login", { replace: true, state: {} }))} />;
  }

  const allLinks: Array<{
    to: string;
    label: string;
    perm: "reservations" | "vendre" | "embarquement" | "rapports" | null;
    end: boolean;
    adminOnly: boolean;
  }> = [
    { to: "/agence", label: t("agency.nav.dashboard"), perm: null, end: true, adminOnly: false },
    { to: "/agence/departs", label: t("agency.nav.departures"), perm: null, end: false, adminOnly: true },
    { to: "/agence/places", label: t("agency.nav.seats"), perm: "reservations", end: false, adminOnly: false },
    { to: "/agence/reservations", label: t("agency.nav.bookings"), perm: "reservations", end: false, adminOnly: false },
    { to: "/agence/guichet", label: t("agency.nav.counter"), perm: "vendre", end: false, adminOnly: false },
    { to: "/agence/embarquement", label: t("agency.nav.boarding"), perm: "embarquement", end: false, adminOnly: false },
    { to: "/agence/rapports", label: t("agency.nav.reports"), perm: "rapports", end: false, adminOnly: false },
    { to: "/agence/vehicules", label: t("agency.nav.vehicles"), perm: null, end: false, adminOnly: true },
    { to: "/agence/chauffeurs", label: t("agency.nav.drivers"), perm: null, end: false, adminOnly: true },
    { to: "/agence/equipe", label: t("agency.nav.team"), perm: null, end: false, adminOnly: true },
    { to: "/agence/parametres", label: t("agency.nav.settings"), perm: null, end: false, adminOnly: true },
  ];

  const links = allLinks.filter((l) => {
    if (l.adminOnly && staff.role !== "admin") return false;
    if (l.perm && !hasPerm(staff, l.perm)) return false;
    return true;
  });

  const mobile = staff.role === "admin"
    ? [
        { to: "/agence", label: t("agency.nav.home"), end: true },
        { to: "/agence/departs", label: t("agency.nav.departures"), end: false },
        { to: "/agence/reservations", label: t("agency.nav.bookings"), end: false },
        { to: "/agence/guichet", label: t("agency.nav.more"), end: false },
      ]
    : [
        { to: "/agence", label: t("agency.nav.home"), end: true },
        ...(hasPerm(staff, "vendre") ? [{ to: "/agence/guichet", label: t("agency.nav.sell"), end: false }] : []),
        ...(hasPerm(staff, "reservations")
          ? [{ to: "/agence/reservations", label: t("agency.nav.bookings"), end: false }]
          : []),
        ...(hasPerm(staff, "embarquement")
          ? [{ to: "/agence/embarquement", label: t("agency.nav.boardingShort"), end: false }]
          : []),
      ];

  return (
    <div className="page max-w-5xl pb-20 md:pb-8">
      <div className="flex items-end justify-between gap-3 mb-4 flex-wrap">
        <div>
          <div className="text-xs font-bold uppercase tracking-wide text-slate-400">{t("agency.space")}</div>
          <h1 className="h1">{agency.name}</h1>
          <p className="muted text-sm">
            {staff.name} · {staff.role === "admin" ? t("agency.owner") : t("agency.employee")}
          </p>
        </div>
        <button
          type="button"
          className="btn-ghost text-sm text-rose-700"
          onClick={async () => {
            await logoutAgency();
            navigate("/login", { replace: true, state: {} });
          }}
        >
          {t("nav.logout")}
        </button>
      </div>
      <nav className="hidden md:flex gap-1 overflow-x-auto mb-5 pb-1">
        {links.map((l) => (
          <NavLink
            key={l.to}
            to={l.to}
            end={l.end}
            className={({ isActive }) =>
              cn(
                "px-3 py-1.5 rounded-full text-xs font-semibold whitespace-nowrap",
                isActive ? "bg-brand-600 text-white" : "bg-white text-slate-600 ring-1 ring-slate-200"
              )
            }
          >
            {l.label}
          </NavLink>
        ))}
      </nav>
      <Outlet />
      <nav className="md:hidden fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-100 pb-[env(safe-area-inset-bottom)]">
        <div className="grid" style={{ gridTemplateColumns: `repeat(${mobile.length}, minmax(0,1fr))` }}>
          {mobile.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              end={l.end}
              className={({ isActive }) =>
                cn(
                  "py-2 text-[10px] font-semibold text-center",
                  isActive ? "text-brand-600" : "text-slate-400"
                )
              }
            >
              {l.label}
            </NavLink>
          ))}
        </div>
      </nav>
    </div>
  );
}

function ForcePasswordChange({ onLogout }: { onLogout: () => void }) {
  const { t } = useTranslation();
  const [pwd, setPwd] = useState("");
  const [pwd2, setPwd2] = useState("");
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    if (pwd !== pwd2) {
      setErr(t("agency.pwd.mismatch"));
      return;
    }
    setBusy(true);
    try {
      await changeAgencyPassword(pwd);
    } catch (er) {
      setErr(er instanceof Error ? er.message : t("common.error"));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="page max-w-md">
      <form onSubmit={(e) => void submit(e)} className="card p-6 space-y-3">
        <h1 className="h2">{t("agency.pwd.title")}</h1>
        <p className="text-sm text-slate-500">{t("agency.pwd.lead")}</p>
        <PasswordInput
          value={pwd}
          onChange={setPwd}
          placeholder={t("agency.pwd.new")}
          autoComplete="new-password"
          required
        />
        <PasswordInput
          value={pwd2}
          onChange={setPwd2}
          placeholder={t("agency.pwd.confirm")}
          autoComplete="new-password"
          required
        />
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <button className="btn-primary w-full" disabled={busy}>
          {t("agency.pwd.save")}
        </button>
        <button type="button" className="btn-ghost w-full text-sm" onClick={onLogout}>
          {t("nav.logout")}
        </button>
      </form>
    </div>
  );
}
