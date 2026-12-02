import { Link } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAgency } from "../../lib/agency/useAgency";
import { freeSeatCount, seatsByChannel, tripDisplayStatus } from "../../lib/agency/rules";
import { localizeCityName } from "../../lib/agency/cities";
import { displayFromPrice, isMultiStop } from "../../lib/agency/trip";
import { CHANNEL_COLOR } from "../../lib/agency/types";
import { formatPrice } from "../../lib/utils";

export default function AgencyDashboard() {
  const { t, i18n } = useTranslation();
  const { trips, bookings, staff, db } = useAgency();
  const lang = i18n.language;
  const locale = lang.startsWith("ar") ? "ar-MR" : "fr-FR";
  const upcoming = trips
    .filter((tr) => tr.status === "publie" && new Date(tr.departAt).getTime() > Date.now())
    .sort((a, b) => a.departAt.localeCompare(b.departAt))
    .slice(0, 6);
  const week = Date.now() - 7 * 86400000;
  const weekBookings = bookings.filter((b) => new Date(b.createdAt).getTime() >= week && b.status !== "annulee");
  const pending = bookings.filter((b) => b.status === "attente");
  const sold = bookings.filter((b) => b.status === "confirmee" || b.status === "terminee").reduce((s, b) => s + b.seats, 0);
  const remaining = upcoming.reduce((s, tr) => s + freeSeatCount(db, tr), 0);
  const published = trips.filter((tr) => tr.status === "publie" && new Date(tr.departAt) > new Date()).length;

  const byCh = { app: 0, guichet: 0, sous: 0 };
  for (const b of weekBookings) {
    if (b.pay === "paye" || b.pay === "rembourse_partiel") {
      byCh[b.channel] += b.pay === "paye" ? b.total : b.total - (b.refund ?? 0);
    }
  }

  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 sm:grid-cols-5 gap-3">
        <Stat label={t("agency.statPublished")} value={String(published)} />
        <Stat label={t("agency.statBookings")} value={String(bookings.length)} />
        <Stat label={t("agency.statSold")} value={String(sold)} />
        <Stat label={t("agency.statRemaining")} value={String(remaining)} />
        <Stat label={t("agency.statPending")} value={String(pending.length)} tone="amber" />
      </div>

      <section>
        <h2 className="h2 mb-2">{t("agency.upcoming")}</h2>
        {upcoming.length === 0 ? (
          <p className="muted text-sm">
            {t("agency.noUpcoming")}
            {staff?.role === "admin" ? t("agency.publishOne") : ""}
          </p>
        ) : (
          <div className="space-y-2">
            {upcoming.map((tr) => {
              const st = tripDisplayStatus(db, tr);
              const ch = seatsByChannel(db, tr.id);
              return (
                <Link key={tr.id} to="/agence/places" className="card p-3 block hover:shadow-sm">
                  <div className="flex justify-between gap-2">
                    <div>
                      <div className="font-bold">
                        {localizeCityName(tr.fromName, lang)} → {localizeCityName(tr.toName, lang)}
                      </div>
                      <div className="text-xs text-slate-500">
                        {new Date(tr.departAt).toLocaleString(locale, {
                          weekday: "short",
                          day: "numeric",
                          month: "short",
                          hour: "2-digit",
                          minute: "2-digit",
                        })}{" "}
                        · {isMultiStop(tr) ? t("agency.fromPrice", { price: formatPrice(displayFromPrice(tr)) }) : formatPrice(tr.price)}
                      </div>
                    </div>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded-full h-fit ${badge(st)}`}>
                      {t(`agency.status.${st}`)} · {t("agency.freeShort", { n: freeSeatCount(db, tr) })}
                    </span>
                  </div>
                  <div className="mt-2 h-2 rounded-full overflow-hidden flex bg-slate-100">
                    {(["app", "guichet"] as const).map((c) => (
                      <div
                        key={c}
                        title={`${t(`agency.channel.${c}`)} ${ch[c]}`}
                        style={{
                          width: `${(ch[c] / tr.seats) * 100}%`,
                          background: CHANNEL_COLOR[c],
                        }}
                      />
                    ))}
                  </div>
                </Link>
              );
            })}
          </div>
        )}
      </section>

      <section>
        <h2 className="h2 mb-2">{t("agency.sales7d")}</h2>
        <div className="grid grid-cols-2 gap-2">
          {(["app", "guichet"] as const).map((c) => (
            <div key={c} className="card p-3">
              <div className="text-[10px] font-bold uppercase" style={{ color: CHANNEL_COLOR[c] }}>
                {t(`agency.channel.${c}`)}
              </div>
              <div className="font-extrabold">{formatPrice(byCh[c])}</div>
            </div>
          ))}
        </div>
      </section>

      {pending.length > 0 && (
        <section>
          <h2 className="h2 mb-2">{t("agency.pendingTitle")}</h2>
          <Link to="/agence/reservations" className="text-sm font-semibold text-brand-700">
            {t("agency.pendingLink", { n: pending.length })}
          </Link>
        </section>
      )}
    </div>
  );
}

function Stat({ label, value, tone }: { label: string; value: string; tone?: "amber" }) {
  return (
    <div className="card p-3">
      <div className="text-[10px] uppercase tracking-wide text-slate-400">{label}</div>
      <div className={`text-xl font-extrabold ${tone === "amber" ? "text-amber-600" : "text-brand-700"}`}>
        {value}
      </div>
    </div>
  );
}

function badge(st: string) {
  if (st === "ouvert") return "bg-emerald-100 text-emerald-800";
  if (st === "presque") return "bg-amber-100 text-amber-800";
  if (st === "complet") return "bg-rose-100 text-rose-800";
  if (st === "selon") return "bg-indigo-100 text-indigo-800";
  if (st === "annule") return "bg-slate-200 text-slate-600";
  return "bg-slate-100 text-slate-500";
}
