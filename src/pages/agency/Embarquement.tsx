import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgency } from "../../lib/agency/useAgency";
import { boardTicket, inspectTicket } from "../../lib/agency/store";
import { localizeCityName } from "../../lib/agency/cities";
import { CHANNEL_COLOR } from "../../lib/agency/types";

const MSG_KEYS: Record<string, string> = {
  ok: "agency.board.ok",
  used: "agency.board.used",
  unpaid: "agency.board.unpaid",
  wrong_day: "agency.board.wrong_day",
  cancelled: "agency.board.cancelled",
  other_agency: "agency.board.other_agency",
  unknown: "agency.board.unknown",
};

export default function AgencyEmbarquement() {
  const { t, i18n } = useTranslation();
  const lang = i18n.language;
  const locale = lang.startsWith("ar") ? "ar-MR" : "fr-FR";
  const { trips, bookings } = useAgency();
  const upcoming = trips
    .filter((tr) => tr.status === "publie")
    .sort((a, b) => a.departAt.localeCompare(b.departAt));
  const [tripId, setTripId] = useState(upcoming[0]?.id ?? "");
  const [code, setCode] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [ok, setOk] = useState<boolean | null>(null);
  const [unpaidId, setUnpaidId] = useState<string | null>(null);
  const trip = trips.find((x) => x.id === tripId) ?? upcoming[0];
  const list = bookings.filter((b) => b.tripId === trip?.id && b.status !== "annulee");

  const [busy, setBusy] = useState(false);

  async function scan() {
    if (busy || !code.trim()) return;
    setUnpaidId(null);
    setBusy(true);
    try {
      await scanInner();
    } catch (e) {
      setOk(false);
      setMsg((e as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function scanInner() {
    const r = await inspectTicket(code);
    const validForTrip = !r.trip || !trip || r.trip.id === trip.id;
    if (r.result === "ok" && r.booking && validForTrip) {
      await boardTicket(r.booking.id);
      setOk(true);
      setMsg(t(MSG_KEYS.ok));
      setCode("");
      return;
    }
    if (r.result === "ok" && r.trip && trip && r.trip.id !== trip.id) {
      setOk(false);
      setMsg(t("agency.board.wrongTrip", {
        from: localizeCityName(r.trip.fromName, lang),
        to: localizeCityName(r.trip.toName, lang),
      }));
      return;
    }
    if (r.result === "unpaid" && r.booking) {
      setUnpaidId(r.booking.id);
    }
    setOk(r.result === "ok");
    setMsg(MSG_KEYS[r.result] ? t(MSG_KEYS[r.result]) : r.result);
  }

  return (
    <div className="space-y-4 max-w-lg">
      <select className="input" value={trip?.id ?? ""} onChange={(e) => setTripId(e.target.value)}>
        {upcoming.map((tr) => (
          <option key={tr.id} value={tr.id}>
            {localizeCityName(tr.fromName, lang)} → {localizeCityName(tr.toName, lang)} · {new Date(tr.departAt).toLocaleString(locale)}
          </option>
        ))}
      </select>
      <div className="flex gap-2">
        <input
          className="input flex-1"
          placeholder={t("agency.board.codePlaceholder")}
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          onKeyDown={(e) => e.key === "Enter" && void scan()}
        />
        <button type="button" className="btn-primary" disabled={busy} onClick={() => void scan()}>
          {t("agency.board.check")}
        </button>
      </div>
      {msg && (
        <div className={`card p-3 font-semibold ${ok ? "bg-emerald-50 text-emerald-800" : "bg-rose-50 text-rose-800"}`}>
          {msg}
        </div>
      )}
      {unpaidId && (
        <button
          type="button"
          className="btn-primary"
          disabled={busy}
          onClick={async () => {
            setBusy(true);
            try {
              await boardTicket(unpaidId, "especes");
              setUnpaidId(null);
              setOk(true);
              setMsg(t("agency.board.cashed"));
            } catch (e) {
              setOk(false);
              setMsg((e as Error).message);
            } finally {
              setBusy(false);
            }
          }}
        >
          {t("agency.board.cashAndBoard")}
        </button>
      )}
      <p className="text-xs text-slate-400">{t("agency.board.qrLater")}</p>
      <ul className="space-y-1">
        {list.map((b) => (
          <li key={b.id} className="flex justify-between text-sm card px-3 py-2">
            <span>
              {b.passenger}{" "}
              <span className="text-[10px]" style={{ color: CHANNEL_COLOR[b.channel] }}>
                {t(`agency.channel.${b.channel}`)}
              </span>
            </span>
            <span className={b.boarded ? "text-emerald-700 font-bold" : "text-slate-400"}>
              {b.boarded ? t("agency.board.boarded") : t("agency.board.toBoard")}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
