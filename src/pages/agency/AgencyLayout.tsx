import { NavLink, Navigate, Outlet, useLocation, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAgency } from "../../lib/agency/useAgency";
import { hasPerm } from "../../lib/agency/rules";
import { logoutAgency } from "../../lib/agency/store";
import { cn } from "../../lib/utils";

export default function AgencyLayout() {
  const { t } = useTranslation();
  const { staff, agency } = useAgency();
  const location = useLocation();
  const navigate = useNavigate();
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
          onClick={() => {
            logoutAgency();
            navigate("/login", { replace: true, state: {} });
          }}
        >
          {t("nav.logout")}
        </button>
      </div>
      <p className="text-xs text-amber-800 bg-amber-50 ring-1 ring-amber-200 rounded-lg px-3 py-2 mb-4">
        {t("agency.demoBanner")}
      </p>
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
