import { useState } from "react";
import { useTranslation } from "react-i18next";
import SeatMap from "../../components/agency/SeatMap";
import { useAgency } from "../../lib/agency/useAgency";
import { localizeCityName } from "../../lib/agency/cities";
import { freeSeatCount, occupancyBySegment, seatsByChannel } from "../../lib/agency/rules";
import { lastStopIndex, tripStops } from "../../lib/agency/trip";
import { CHANNEL_COLOR } from "../../lib/agency/types";

export default function AgencyPlaces() {
  const { t, i18n } = useTranslation();
  const { trips, db } = useAgency();
  const lang = i18n.language;
  const locale = lang.startsWith("ar") ? "ar-MR" : "fr-FR";
  const upcoming = trips
    .filter((tr) => tr.status === "publie" && new Date(tr.departAt).getTime() > Date.now())
    .sort((a, b) => a.departAt.localeCompare(b.departAt));
  const [id, setId] = useState(upcoming[0]?.id ?? "");
  const trip = trips.find((x) => x.id === id) ?? upcoming[0];
  const ch = trip ? seatsByChannel(db, trip.id) : null;
  const segs = trip ? occupancyBySegment(db, trip) : [];
  const stops = trip ? tripStops(trip) : [];
  const [fromIdx, setFromIdx] = useState(0);
  const [toIdx, setToIdx] = useState(trip ? lastStopIndex(trip) : 1);

  return (
    <div className="space-y-4">
      <select
        className="input"
        value={trip?.id ?? ""}
        onChange={(e) => {
          setId(e.target.value);
          const next = trips.find((x) => x.id === e.target.value);
          if (next) {
            setFromIdx(0);
            setToIdx(lastStopIndex(next));
          }
        }}
      >
        {upcoming.map((tr) => (
          <option key={tr.id} value={tr.id}>
            {localizeCityName(tr.fromName, lang)} → {localizeCityName(tr.toName, lang)} · {new Date(tr.departAt).toLocaleString(locale)} · {t("agency.freeShort", { n: freeSeatCount(db, tr) })}
          </option>
        ))}
      </select>
      {!trip ? (
        <p className="muted">{t("agency.noUpcoming")}</p>
      ) : (
        <>
          {stops.length >= 3 && (
            <div className="grid grid-cols-2 gap-2">
              <select
                className="input"
                value={fromIdx}
                onChange={(e) => {
                  const next = Number(e.target.value);
                  setFromIdx(next);
                  if (toIdx <= next) setToIdx(next + 1);
                }}
              >
                {stops.filter((s) => s.index < lastStopIndex(trip)).map((s) => (
                  <option key={s.index} value={s.index}>{t("agency.places.board", { city: localizeCityName(s.city, lang) })}</option>
                ))}
              </select>
              <select className="input" value={toIdx} onChange={(e) => setToIdx(Number(e.target.value))}>
                {stops.filter((s) => s.index > fromIdx).map((s) => (
                  <option key={s.index} value={s.index}>{t("agency.places.alight", { city: localizeCityName(s.city, lang) })}</option>
                ))}
              </select>
            </div>
          )}
          <div className="flex flex-wrap gap-3 text-xs font-semibold">
            {(["app", "guichet"] as const).map((c) => (
              <span key={c} className="inline-flex items-center gap-1">
                <i className="w-3 h-3 rounded-sm inline-block" style={{ background: CHANNEL_COLOR[c] }} />
                {t(`agency.channel.${c}`)} {ch?.[c]}
              </span>
            ))}
            <span>{t("agency.places.free", { n: ch?.libre ?? 0 })}</span>
            <span className="text-slate-400">{t("agency.places.pendingHatch")}</span>
          </div>
          <div className="card p-4 overflow-x-auto">
            <SeatMap db={db} trip={trip} fromIdx={fromIdx} toIdx={toIdx} />
          </div>
          {segs.length > 0 && (
            <table className="w-full text-sm">
              <thead>
                <tr className="text-start text-xs text-slate-400">
                  <th className="py-1">{t("agency.places.segment")}</th>
                  <th>{t("agency.places.occupied")}</th>
                  <th>{t("agency.places.available")}</th>
                </tr>
              </thead>
              <tbody>
                {segs.map((s) => (
                  <tr key={`${s.from}-${s.to}`} className="border-t border-slate-100">
                    <td className="py-2">{localizeCityName(s.from, lang)} → {localizeCityName(s.to, lang)}</td>
                    <td>{s.occupied}</td>
                    <td>{s.free}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </>
      )}
    </div>
  );
}
