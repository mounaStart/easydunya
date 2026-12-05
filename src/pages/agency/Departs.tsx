import { useMemo, useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { useAgency } from "../../lib/agency/useAgency";
import { cancelTrip, publishTrip } from "../../lib/agency/store";
import { freeSeatCount, tripDisplayStatus } from "../../lib/agency/rules";
import { SUGGESTED_FARES } from "../../lib/agency/types";
import { buildFares } from "../../lib/agency/trip";
import type { AgencyStop } from "../../lib/agency/types";
import { cityLabel, localizeCityName } from "../../lib/agency/cities";
import { useCities } from "../../hooks/useCities";
import { FALLBACK_TRIP_CITIES } from "../../lib/agency/public";
import { formatPrice } from "../../lib/utils";

type Tab = "venir" | "passes" | "annules";

export default function AgencyDeparts() {
  const { t, i18n } = useTranslation();
  const { trips, vehicles, drivers, agency, db } = useAgency();
  const { tripCities } = useCities();
  const cities = tripCities.length ? tripCities : FALLBACK_TRIP_CITIES;
  const [tab, setTab] = useState<Tab>("venir");
  const [open, setOpen] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const lang = i18n.language;
  const locale = lang.startsWith("ar") ? "ar-MR" : "fr-FR";

  const filtered = useMemo(() => {
    const now = Date.now();
    return trips.filter((tr) => {
      if (tab === "annules") return tr.status === "annule";
      if (tab === "passes") return tr.status === "publie" && new Date(tr.departAt).getTime() < now;
      return tr.status === "publie" && new Date(tr.departAt).getTime() >= now;
    }).filter((tr) =>
      !q || `${tr.fromName} ${tr.toName}`.toLowerCase().includes(q.toLowerCase())
    );
  }, [trips, tab, q]);

  return (
    <div>
      <div className="flex gap-2 mb-3 flex-wrap">
        {(["venir", "passes", "annules"] as Tab[]).map((k) => (
          <button
            key={k}
            type="button"
            onClick={() => setTab(k)}
            className={`px-3 py-1.5 rounded-full text-xs font-semibold ${
              tab === k ? "bg-brand-600 text-white" : "bg-white ring-1 ring-slate-200"
            }`}
          >
            {k === "venir" ? t("agency.tabUpcoming") : k === "passes" ? t("agency.tabPast") : t("agency.tabCancelled")}
          </button>
        ))}
        <input
          className="input flex-1 min-w-[8rem] text-sm"
          placeholder={t("agency.searchPlaceholder")}
          value={q}
          onChange={(e) => setQ(e.target.value)}
        />
        <button type="button" className="btn-primary text-sm" onClick={() => setOpen(true)}>
          {t("agency.publish")}
        </button>
      </div>
      <div className="space-y-2">
        {filtered.map((tr) => {
          const st = tripDisplayStatus(db, tr);
          const v = vehicles.find((x) => x.id === tr.vehicleId);
          const d = drivers.find((x) => x.id === tr.driverId);
          const via = tr.stops && tr.stops.length >= 3
            ? tr.stops.slice(1, -1).map((s) => localizeCityName(s.city, lang)).join(", ")
            : "";
          return (
            <div key={tr.id} className="card p-4">
              <div className="flex justify-between gap-2 flex-wrap">
                <div>
                  <div className="font-bold">
                    {localizeCityName(tr.fromName, lang)} → {localizeCityName(tr.toName, lang)}
                    {via ? (
                      <span className="font-normal text-xs text-slate-500"> {t("agency.via", { cities: via })}</span>
                    ) : null}
                  </div>
                  <div className="text-xs text-slate-500">
                    {new Date(tr.departAt).toLocaleString(locale)} · {formatPrice(tr.price)} · {freeSeatCount(db, tr)}/{tr.seats} · {v?.plate} · {d ? `${d.first} ${d.last}` : t("agency.noDriverAssigned")}
                  </div>
                  <div className="text-xs text-slate-400 mt-1">{tr.meeting}</div>
                </div>
                {tab === "venir" && (
                  <button
                    type="button"
                    className="btn-ghost text-rose-700 text-xs"
                    onClick={async () => {
                      if (!confirm(t("agency.cancelTripConfirm"))) return;
                      try {
                        await cancelTrip(tr.id, t("agency.cancelTrip"));
                      } catch (e) {
                        alert(e instanceof Error ? e.message : t("common.error"));
                      }
                    }}
                  >
                    {t("agency.cancelTrip")}
                  </button>
                )}
              </div>
              <div className="text-[10px] mt-1 font-bold text-slate-400 uppercase">{t(`agency.status.${st}`)}</div>
            </div>
          );
        })}
        {filtered.length === 0 && <p className="muted text-sm">{t("agency.noDepartures")}</p>}
      </div>

      {open && (
        <PublishModal
          cities={cities}
          vehicles={vehicles.filter((v) => v.active && v.available)}
          drivers={drivers.filter((d) => d.active)}
          defaultMeeting={agency?.address ?? "Gare routière"}
          onClose={() => setOpen(false)}
          err={err}
          setErr={setErr}
        />
      )}
    </div>
  );
}

function PublishModal({
  cities,
  vehicles,
  drivers,
  defaultMeeting,
  onClose,
  err,
  setErr,
}: {
  cities: { id: string; name_fr: string; name_ar?: string | null }[];
  vehicles: { id: string; brand: string; model: string; plate: string; seats: number }[];
  drivers: { id: string; first: string; last: string }[];
  defaultMeeting: string;
  onClose: () => void;
  err: string | null;
  setErr: (s: string | null) => void;
}) {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const [fromId, setFromId] = useState(cities[0]?.id ?? "");
  const [toId, setToId] = useState(cities[1]?.id ?? "");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("07:00");
  const [price, setPrice] = useState(700);
  const [vehicleId, setVehicleId] = useState(vehicles[0]?.id ?? "");
  const [driverId, setDriverId] = useState(drivers[0]?.id ?? "");
  const [seats, setSeats] = useState(vehicles[0]?.seats ?? 14);
  const [meeting, setMeeting] = useState(defaultMeeting);
  const [notes, setNotes] = useState("");
  const [via, setVia] = useState<string[]>([]);
  const [viaPick, setViaPick] = useState("");

  const fromCity = cities.find((c) => c.id === fromId);
  const toCity = cities.find((c) => c.id === toId);
  const fromName = fromCity?.name_fr ?? "";
  const toName = toCity?.name_fr ?? "";
  const suggest = fromName === "Nouakchott" ? SUGGESTED_FARES[toName] : undefined;

  function onVehicle(id: string) {
    setVehicleId(id);
    const v = vehicles.find((x) => x.id === id);
    if (v) setSeats(v.seats);
  }

  async function submit(e: FormEvent) {
    e.preventDefault();
    setErr(null);
    if (!driverId) {
      setErr(t("agency.needDriver"));
      return;
    }
    try {
      const departAt = new Date(`${date}T${time}:00`).toISOString();
      const viaCities = via
        .map((id) => cities.find((c) => c.id === id))
        .filter((c): c is { id: string; name_fr: string; name_ar?: string | null } => !!c);
      let stops: AgencyStop[] | null = null;
      let fares: Record<string, number> | null = null;
      if (viaCities.length) {
        const all = [
          { id: fromId, name_fr: fromName },
          ...viaCities,
          { id: toId, name_fr: toName },
        ];
        stops = all.map((c, i) => ({
          index: i,
          cityId: c.id,
          city: c.name_fr,
          time: i === 0 ? time : null,
        }));
        fares = buildFares(stops);
      }
      const endFare = stops && fares ? fares[`0-${stops.length - 1}`] : undefined;
      await publishTrip({
        fromCityId: fromId,
        toCityId: toId,
        fromName,
        toName,
        departAt,
        price: endFare ?? price,
        vehicleId,
        driverId,
        seats,
        meeting,
        notes: notes || null,
        stops,
        fares,
      });
      onClose();
    } catch (er) {
      setErr(er instanceof Error ? er.message : t("common.error"));
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-end sm:items-center justify-center p-3">
      <form onSubmit={submit} className="bg-white rounded-2xl p-5 w-full max-w-lg space-y-3 max-h-[90vh] overflow-y-auto">
        <h2 className="h2">{t("agency.publishTitle")}</h2>
        <div className="grid sm:grid-cols-2 gap-2">
          <select className="input" value={fromId} onChange={(e) => setFromId(e.target.value)} required>
            {cities.map((c) => <option key={c.id} value={c.id}>{cityLabel(c, lang)}</option>)}
          </select>
          <select className="input" value={toId} onChange={(e) => setToId(e.target.value)} required>
            {cities.map((c) => <option key={c.id} value={c.id}>{cityLabel(c, lang)}</option>)}
          </select>
          <input className="input" type="date" required value={date} onChange={(e) => setDate(e.target.value)} />
          <input className="input" type="time" required value={time} onChange={(e) => setTime(e.target.value)} />
          <input className="input" type="number" min={50} value={price} onChange={(e) => setPrice(Number(e.target.value))} />
          <select className="input" value={vehicleId} onChange={(e) => onVehicle(e.target.value)}>
            {vehicles.map((v) => <option key={v.id} value={v.id}>{v.brand} {v.model} · {v.plate} ({v.seats})</option>)}
          </select>
          <select className="input" value={driverId} onChange={(e) => setDriverId(e.target.value)} required>
            {drivers.length === 0 && <option value="">{t("agency.noDrivers")}</option>}
            {drivers.map((d) => <option key={d.id} value={d.id}>{d.first} {d.last}</option>)}
          </select>
          <input className="input" type="number" min={1} max={60} value={seats} onChange={(e) => setSeats(Number(e.target.value))} />
        </div>
        {drivers.length === 0 && <p className="text-xs text-rose-600">{t("agency.needDriver")}</p>}
        {suggest && (
          <p className="text-xs text-brand-700">{t("agency.usualFare", { price: formatPrice(suggest.price), hours: suggest.hours })}</p>
        )}
        <div className="space-y-1">
          <div className="text-xs font-semibold text-slate-500">{t("agency.stopsOptional")}</div>
          <div className="flex gap-2">
            <select className="input flex-1" value={viaPick} onChange={(e) => setViaPick(e.target.value)}>
              <option value="">{t("agency.addCity")}</option>
              {cities
                .filter((c) => c.id !== fromId && c.id !== toId && !via.includes(c.id))
                .map((c) => (
                  <option key={c.id} value={c.id}>{cityLabel(c, lang)}</option>
                ))}
            </select>
            <button
              type="button"
              className="btn-ghost text-sm"
              onClick={() => {
                if (viaPick) setVia((v) => [...v, viaPick]);
                setViaPick("");
              }}
            >
              {t("agency.add")}
            </button>
          </div>
          {via.map((id, i) => (
            <div key={id} className="flex justify-between text-sm">
              <span>{i + 1}. {cityLabel(cities.find((c) => c.id === id) ?? { name_fr: id }, lang)}</span>
              <button type="button" className="text-rose-600 text-xs" onClick={() => setVia((v) => v.filter((x) => x !== id))}>{t("agency.remove")}</button>
            </div>
          ))}
        </div>
        <input className="input" value={meeting} onChange={(e) => setMeeting(e.target.value)} placeholder={t("agency.meetingPlaceholder")} required />
        <textarea className="input" rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} placeholder={t("agency.notes")} />
        {err && <p className="text-sm text-rose-600">{err}</p>}
        <div className="flex gap-2 justify-end">
          <button type="button" className="btn-ghost" onClick={onClose}>{t("agency.close")}</button>
          <button type="submit" className="btn-primary" disabled={!driverId}>{t("agency.publish")}</button>
        </div>
      </form>
    </div>
  );
}
