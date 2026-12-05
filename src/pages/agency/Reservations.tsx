import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { useAgency } from "../../lib/agency/useAgency";
import { refundForCancel } from "../../lib/agency/rules";
import { cancelBooking } from "../../lib/agency/store";
import { CHANNEL_COLOR } from "../../lib/agency/types";
import { legLabel } from "../../lib/agency/trip";
import { formatPrice } from "../../lib/utils";

export default function AgencyReservations() {
  const { t, i18n } = useTranslation();
  const { bookings, trips, agency } = useAgency();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState("");
  const [channel, setChannel] = useState("");
  const [selected, setSelected] = useState<string | null>(null);

  const list = useMemo(
    () =>
      bookings.filter((b) => {
        if (status && b.status !== status) return false;
        if (channel && b.channel !== channel) return false;
        if (q && !`${b.passenger} ${b.phone} ${b.code}`.toLowerCase().includes(q.toLowerCase())) return false;
        return true;
      }),
    [bookings, q, status, channel]
  );
  const b = bookings.find((x) => x.id === selected);
  const trip = trips.find((x) => x.id === b?.tripId);

  return (
    <div className="grid lg:grid-cols-[1fr_20rem] gap-4">
      <div>
        <div className="flex flex-wrap gap-2 mb-3">
          <input className="input flex-1 min-w-[10rem]" placeholder={t("agency.searchBooking")} value={q} onChange={(e) => setQ(e.target.value)} />
          <select className="input w-36" value={status} onChange={(e) => setStatus(e.target.value)}>
            <option value="">{t("agency.allStatuses")}</option>
            <option value="confirmee">{t("agency.bookingStatus.confirmee")}</option>
            <option value="attente">{t("agency.bookingStatus.attente")}</option>
            <option value="annulee">{t("agency.bookingStatus.annulee")}</option>
            <option value="terminee">{t("agency.bookingStatus.terminee")}</option>
          </select>
          <select className="input w-36" value={channel} onChange={(e) => setChannel(e.target.value)}>
            <option value="">{t("agency.allChannels")}</option>
            <option value="app">{t("agency.channel.app")}</option>
            <option value="guichet">{t("agency.channel.guichet")}</option>
          </select>
        </div>
        <div className="overflow-x-auto card">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-start text-xs text-slate-400">
                <th className="p-2">{t("agency.colCode")}</th>
                <th>{t("agency.colPassenger")}</th>
                <th>{t("agency.colSeats")}</th>
                <th>{t("agency.colChannel")}</th>
                <th>{t("agency.colStatus")}</th>
                <th>{t("agency.colTotal")}</th>
              </tr>
            </thead>
            <tbody>
              {list.map((row) => (
                <tr
                  key={row.id}
                  className="border-t border-slate-100 cursor-pointer hover:bg-slate-50"
                  onClick={() => setSelected(row.id)}
                >
                  <td className="p-2 font-mono text-xs">{row.code}</td>
                  <td>
                    {row.passenger}
                    <div className="text-[10px] text-slate-400">{row.phone}</div>
                  </td>
                  <td>{row.seatNos.join(", ")}</td>
                  <td style={{ color: CHANNEL_COLOR[row.channel] }}>{t(`agency.channel.${row.channel}`)}</td>
                  <td>{t(`agency.bookingStatus.${row.status}`)}</td>
                  <td>{formatPrice(row.total)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
      <aside>
        {!b || !trip || !agency ? (
          <p className="muted text-sm">{t("agency.selectBooking")}</p>
        ) : (
          <div className="card p-4 space-y-2 text-sm">
            <div className="font-bold">{b.passenger}</div>
            <div className="text-xs text-slate-500">
              {b.code} · {b.phone}
            </div>
            <div>{legLabel(trip, b.fromIdx, b.toIdx, i18n.language)}</div>
            <div>{t("agency.seatsLine", { seats: b.seatNos.join(", ") })}</div>
            <div>
              {formatPrice(b.total)} · {t(`agency.pay.${b.pay}`)}
            </div>
            {b.status !== "annulee" && b.status !== "terminee" && (
              <button
                type="button"
                className="btn-ghost text-rose-700 text-sm"
                onClick={async () => {
                  const rf = refundForCancel(agency, trip, b);
                  if (!confirm(t("agency.cancelBookingConfirm", { amount: formatPrice(rf.refund) }))) return;
                  try {
                    await cancelBooking(b.id, t("agency.cancelBooking"));
                  } catch (e) {
                    alert(e instanceof Error ? e.message : t("common.error"));
                  }
                }}
              >
                {t("agency.cancelBooking")}
              </button>
            )}
          </div>
        )}
      </aside>
    </div>
  );
}
