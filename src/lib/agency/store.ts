import { supabase } from "../supabase";
import {
  AGENCY_LOGIN_RE,
  agencyLoginToEmail,
  agencySupabase,
  functionErrorMessage,
} from "./client";
import { freeSeatCount, hasAnyFreeSeat, hasPerm, sameDay } from "./rules";
import type {
  Agency,
  AgencyBooking,
  AgencyChannel,
  AgencyDB,
  AgencyDriver,
  AgencyPayMethod,
  AgencyPayStatus,
  AgencyPerm,
  AgencyPoint,
  AgencyStaff,
  AgencyStaffRole,
  AgencyStop,
  AgencyTrip,
  AgencyVehicle,
} from "./types";

type Listener = () => void;
type Row = Record<string, unknown>;

const listeners = new Set<Listener>();
const EMPTY_DB: AgencyDB = {
  agencies: [],
  points: [],
  staff: [],
  vehicles: [],
  drivers: [],
  trips: [],
  bookings: [],
};

let db: AgencyDB = EMPTY_DB;
let me: AgencyStaff | null = null;
let sessionUserId: string | null = null;
let loading = true;
let inflight: Promise<void> | null = null;
let lastFetch = 0;
let realtimeStarted = false;
let refreshTimer: ReturnType<typeof setTimeout> | null = null;

if (typeof window !== "undefined") {
  try {
    // Anciennes données de démo (comptes et mots de passe en clair).
    for (const k of ["ed_agency_v1", "ed_agency_v2", "ed_agency_session"]) localStorage.removeItem(k);
  } catch {
    /* stockage indisponible */
  }
}

function notify() {
  listeners.forEach((l) => l());
}

export function subscribeAgency(fn: Listener): () => void {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

export function getAgencyDb(): AgencyDB {
  return db;
}

/** Vrai tant que la première lecture serveur (session agence comprise) n'est pas terminée. */
export function isAgencyLoading(): boolean {
  return loading;
}

// ---------------------------------------------------------------------
// Conversion lignes SQL → objets de l'application
// ---------------------------------------------------------------------
const str = (v: unknown, d = "") => (v == null ? d : String(v));
const strOrNull = (v: unknown) => (v == null || v === "" ? null : String(v));
const num = (v: unknown, d = 0) => (v == null ? d : Number(v));

function mapAgency(r: Row): Agency {
  return {
    id: str(r.id),
    name: str(r.name),
    slug: str(r.slug),
    contact: strOrNull(r.contact),
    address: str(r.address),
    city: str(r.city, "Nouakchott"),
    phone: strOrNull(r.phone),
    whatsapp: strOrNull(r.whatsapp),
    email: strOrNull(r.email),
    logo: strOrNull(r.logo),
    cancelHours: num(r.cancel_hours, 3),
    cancelFee: num(r.cancel_fee, 20),
    twoFA: Boolean(r.two_fa),
    status: (str(r.status, "approved") as Agency["status"]),
    createdAt: str(r.created_at),
  };
}

function mapStaff(r: Row): AgencyStaff {
  return {
    id: str(r.id),
    agencyId: str(r.agency_id),
    login: str(r.login),
    email: str(r.email),
    name: str(r.name),
    role: str(r.role, "agent") as AgencyStaffRole,
    pointId: str(r.point_id, "principal"),
    perms: (Array.isArray(r.perms) ? r.perms : []) as AgencyPerm[],
    active: r.active !== false,
    mustChangePassword: Boolean(r.must_change_password),
    lastLogin: strOrNull(r.last_login),
  };
}

function mapPoint(r: Row): AgencyPoint {
  return {
    id: str(r.id),
    agencyId: str(r.agency_id),
    name: str(r.name),
    address: str(r.address),
    phone: strOrNull(r.phone),
    active: r.active !== false,
  };
}

function mapVehicle(r: Row): AgencyVehicle {
  return {
    id: str(r.id),
    agencyId: str(r.agency_id),
    brand: str(r.brand),
    model: str(r.model),
    plate: str(r.plate),
    seats: num(r.seats, 1),
    year: num(r.year, 0),
    available: r.available !== false,
    active: r.active !== false,
  };
}

function mapDriver(r: Row): AgencyDriver {
  return {
    id: str(r.id),
    agencyId: str(r.agency_id),
    first: str(r.first),
    last: str(r.last),
    phone: str(r.phone),
    photo: strOrNull(r.photo),
    vehicleId: strOrNull(r.vehicle_id),
    active: r.active !== false,
  };
}

function mapTrip(r: Row): AgencyTrip {
  return {
    id: str(r.id),
    agencyId: str(r.agency_id),
    fromCityId: str(r.from_city_id),
    toCityId: str(r.to_city_id),
    fromName: str(r.from_name),
    toName: str(r.to_name),
    departAt: str(r.depart_at),
    price: num(r.price),
    vehicleId: str(r.vehicle_id),
    driverId: strOrNull(r.driver_id),
    seats: num(r.seats, 1),
    meeting: str(r.meeting),
    notes: strOrNull(r.notes),
    status: str(r.status, "publie") as AgencyTrip["status"],
    stops: Array.isArray(r.stops) ? (r.stops as AgencyStop[]) : null,
    fares: r.fares && typeof r.fares === "object" ? (r.fares as Record<string, number>) : null,
  };
}

function mapBooking(r: Row): AgencyBooking {
  return {
    id: str(r.id),
    code: str(r.code),
    agencyId: str(r.agency_id),
    tripId: str(r.trip_id),
    fromIdx: num(r.from_idx),
    toIdx: num(r.to_idx, 1),
    passenger: str(r.passenger),
    phone: str(r.phone),
    seats: num(r.seats, 1),
    seatNos: (Array.isArray(r.seat_nos) ? r.seat_nos : []).map(Number),
    total: num(r.total),
    channel: str(r.channel, "guichet") as AgencyChannel,
    pointId: str(r.point_id, "principal"),
    agentId: strOrNull(r.agent_id),
    status: str(r.status, "attente") as AgencyBooking["status"],
    pay: str(r.pay, "a_payer") as AgencyPayStatus,
    payMethod: strOrNull(r.pay_method) as AgencyPayMethod | null,
    createdAt: str(r.created_at),
    boarded: Boolean(r.boarded),
    boardedAt: strOrNull(r.boarded_at),
    refund: r.refund == null ? null : Number(r.refund),
    cancelReason: strOrNull(r.cancel_reason),
    cancelledAt: strOrNull(r.cancelled_at),
  };
}

/** Occupation publique (sans nom ni téléphone) : suffit pour le plan des places. */
function mapPublicSeats(r: Row, i: number, trips: AgencyTrip[]): AgencyBooking {
  const tripId = str(r.trip_id);
  const seatNos = (Array.isArray(r.seat_nos) ? r.seat_nos : []).map(Number);
  return {
    ...mapBooking({}),
    id: `pub-${i}`,
    agencyId: trips.find((t) => t.id === tripId)?.agencyId ?? "",
    tripId,
    fromIdx: num(r.from_idx),
    toIdx: num(r.to_idx, 1),
    seats: seatNos.length,
    seatNos,
    channel: str(r.channel, "app") as AgencyChannel,
    status: str(r.status, "confirmee") as AgencyBooking["status"],
  };
}

function rpcError(error: { message?: string } | null, fallback: string): Error {
  const msg = error?.message?.trim();
  return new Error(msg && !/^(fetch|Failed|JWT|permission denied)/i.test(msg) ? msg : fallback);
}

// ---------------------------------------------------------------------
// Lecture serveur
// ---------------------------------------------------------------------
async function fetchAll(): Promise<void> {
  const c = agencySupabase;
  const { data: sess } = await c.auth.getSession();
  sessionUserId = sess.session?.user.id ?? null;

  let staffRow: AgencyStaff | null = null;
  if (sessionUserId) {
    const { data } = await c.from("agency_staff").select("*").eq("id", sessionUserId).maybeSingle();
    staffRow = data ? mapStaff(data as Row) : null;
  }

  const since = new Date(Date.now() - 86_400_000).toISOString();
  const tripsQuery = c.from("agency_trips").select("*").order("depart_at", { ascending: true });
  const [ag, tr, pv, ps] = await Promise.all([
    c.from("agencies").select("*"),
    staffRow
      ? tripsQuery.or(`depart_at.gte.${since},agency_id.eq.${staffRow.agencyId}`)
      : tripsQuery.gte("depart_at", since),
    c.rpc("agency_public_vehicles"),
    c.rpc("agency_public_seats"),
  ]);

  const agencies = ((ag.data ?? []) as Row[]).map(mapAgency);
  const trips = ((tr.data ?? []) as Row[]).map(mapTrip);
  let vehicles = ((pv.data ?? []) as Row[]).map((r) => mapVehicle({ ...r, available: true, active: true }));
  let bookings = ((ps.data ?? []) as Row[]).map((r, i) => mapPublicSeats(r, i, trips));
  let points: AgencyPoint[] = [];
  let drivers: AgencyDriver[] = [];
  let staff: AgencyStaff[] = [];

  const myAgency = staffRow ? agencies.find((a) => a.id === staffRow!.agencyId) : null;
  const scoped = Boolean(staffRow?.active && myAgency?.status === "approved");
  if (staffRow && scoped) {
    const aid = staffRow.agencyId;
    const isAgencyAdmin = staffRow.role === "admin";
    const canSeeBookings =
      isAgencyAdmin || hasPerm(staffRow, "reservations") || hasPerm(staffRow, "vendre") || hasPerm(staffRow, "embarquement");
    const [st, pt, vh, dr, bk] = await Promise.all([
      isAgencyAdmin
        ? c.from("agency_staff").select("*").eq("agency_id", aid).order("created_at")
        : Promise.resolve({ data: [] as Row[] }),
      isAgencyAdmin ? c.from("agency_points").select("*").eq("agency_id", aid) : Promise.resolve({ data: [] as Row[] }),
      isAgencyAdmin ? c.from("agency_vehicles").select("*").eq("agency_id", aid) : Promise.resolve({ data: [] as Row[] }),
      isAgencyAdmin ? c.from("agency_drivers").select("*").eq("agency_id", aid) : Promise.resolve({ data: [] as Row[] }),
      canSeeBookings
        ? c.from("agency_bookings").select("*").eq("agency_id", aid).order("created_at", { ascending: false })
        : Promise.resolve({ data: [] as Row[] }),
    ]);
    staff = isAgencyAdmin ? ((st.data ?? []) as Row[]).map(mapStaff) : [staffRow];
    points = ((pt.data ?? []) as Row[]).map(mapPoint);
    const own = ((vh.data ?? []) as Row[]).map(mapVehicle);
    vehicles = [...vehicles.filter((v) => v.agencyId !== aid), ...own];
    drivers = ((dr.data ?? []) as Row[]).map(mapDriver);
    bookings = [
      ...bookings.filter((b) => b.agencyId !== aid),
      ...((bk.data ?? []) as Row[]).map(mapBooking),
    ];
  }

  me = staffRow;
  db = { agencies, points, staff: staff.length ? staff : staffRow ? [staffRow] : [], vehicles, drivers, trips, bookings };
}

function startRealtime() {
  if (realtimeStarted || typeof window === "undefined") return;
  realtimeStarted = true;
  const schedule = () => {
    if (refreshTimer) clearTimeout(refreshTimer);
    refreshTimer = setTimeout(() => void refreshAgency(true), 600);
  };
  agencySupabase
    .channel("agency-sync")
    .on("postgres_changes", { event: "*", schema: "public", table: "agency_trips" }, schedule)
    .on("postgres_changes", { event: "*", schema: "public", table: "agency_bookings" }, schedule)
    .on("postgres_changes", { event: "*", schema: "public", table: "agencies" }, schedule)
    .subscribe();
  agencySupabase.auth.onAuthStateChange((event) => {
    if (event === "SIGNED_IN" || event === "SIGNED_OUT" || event === "USER_UPDATED") schedule();
  });
  window.addEventListener("focus", () => {
    if (Date.now() - lastFetch > 30_000) void refreshAgency(true);
  });
}

/** Relit les données agence depuis Supabase (dédoublonné, 15 s de cache sauf `force`). */
export function refreshAgency(force = false): Promise<void> {
  startRealtime();
  if (inflight) return inflight;
  if (!force && lastFetch && Date.now() - lastFetch < 15_000) return Promise.resolve();
  inflight = fetchAll()
    .catch(() => {
      /* hors ligne ou migration absente : on garde les données précédentes */
    })
    .finally(() => {
      inflight = null;
      lastFetch = Date.now();
      loading = false;
      notify();
    });
  return inflight;
}

export function hydrateAgencyCloud(): Promise<void> {
  return refreshAgency(false);
}

// ---------------------------------------------------------------------
// Session employé
// ---------------------------------------------------------------------
export async function loginAgency(
  login: string,
  password: string
): Promise<{ error?: string; staff?: AgencyStaff }> {
  const id = login.trim().toLowerCase();
  if (!AGENCY_LOGIN_RE.test(id)) return { error: "Identifiants incorrects." };
  const { data, error } = await agencySupabase.auth.signInWithPassword({
    email: agencyLoginToEmail(id),
    password,
  });
  if (error || !data.user) {
    if (/banned/i.test(error?.message ?? "")) {
      return { error: "Compte désactivé. Contactez l'administrateur de l'agence." };
    }
    return { error: "Identifiants incorrects." };
  }
  const { data: row } = await agencySupabase
    .from("agency_staff")
    .select("*, agencies(status)")
    .eq("id", data.user.id)
    .maybeSingle();
  const agencyStatus = ((row as Row | null)?.agencies as { status?: string } | null)?.status;
  let refusal: string | null = null;
  if (!row) refusal = "Identifiants incorrects.";
  else if (!(row as Row).active) refusal = "Compte désactivé. Contactez l'administrateur de l'agence.";
  else if (agencyStatus === "pending") refusal = "Agence en attente de validation Easy Dunya.";
  else if (agencyStatus !== "approved") refusal = "Agence suspendue. Contactez Easy Dunya.";
  if (refusal) {
    await agencySupabase.auth.signOut();
    return { error: refusal };
  }
  await agencySupabase.rpc("agency_touch_login");
  await refreshAgency(true);
  return { staff: me ?? mapStaff(row as Row) };
}

export function postAgencyLoginPath(staff: AgencyStaff): string {
  if (staff.mustChangePassword) return "/agence";
  if (staff.role === "admin") return "/agence";
  if (hasPerm(staff, "vendre")) return "/agence/guichet";
  if (hasPerm(staff, "reservations")) return "/agence/reservations";
  if (hasPerm(staff, "embarquement")) return "/agence/embarquement";
  return "/agence";
}

export async function logoutAgency(): Promise<void> {
  me = null;
  sessionUserId = null;
  db = { ...db, staff: [], points: [], drivers: [], bookings: db.bookings.filter((b) => b.id.startsWith("pub-")) };
  notify();
  await agencySupabase.auth.signOut();
  await refreshAgency(true);
}

export async function changeAgencyPassword(newPassword: string): Promise<void> {
  if (newPassword.length < 8) throw new Error("Le mot de passe doit contenir au moins 8 caractères.");
  const { error } = await agencySupabase.auth.updateUser({ password: newPassword });
  if (error) {
    if (/different|same/i.test(error.message)) throw new Error("Choisissez un mot de passe différent de l'actuel.");
    throw new Error("Impossible de changer le mot de passe.");
  }
  await agencySupabase.rpc("agency_password_changed");
  await refreshAgency(true);
}

export function currentStaff(): AgencyStaff | null {
  return me && me.active ? me : null;
}

export function currentAgency(): Agency | null {
  if (!me) return null;
  return db.agencies.find((a) => a.id === me!.agencyId) ?? null;
}

function scopedStaff(): AgencyStaff {
  const s = currentStaff();
  if (!s) throw new Error("Session agence expirée. Reconnectez-vous.");
  return s;
}

function assertAdmin(): AgencyStaff {
  const s = scopedStaff();
  if (s.role !== "admin") throw new Error("Réservé à l'administrateur.");
  return s;
}

export function publishedTripsForSearch() {
  return db.trips.filter(
    (t) =>
      t.status === "publie" &&
      new Date(t.departAt).getTime() > Date.now() &&
      db.agencies.find((a) => a.id === t.agencyId)?.status === "approved" &&
      hasAnyFreeSeat(db, t)
  );
}

// ---------------------------------------------------------------------
// Admin Easy Dunya (session principale)
// ---------------------------------------------------------------------
export interface PlatformAgencyData {
  agencies: Agency[];
  staff: AgencyStaff[];
}

export async function loadPlatformAgencies(): Promise<PlatformAgencyData> {
  const [ag, st] = await Promise.all([
    supabase.from("agencies").select("*").order("created_at", { ascending: false }),
    supabase.from("agency_staff").select("*").order("created_at"),
  ]);
  if (ag.error) throw rpcError(ag.error, "Impossible de charger les agences.");
  return {
    agencies: ((ag.data ?? []) as Row[]).map(mapAgency),
    staff: ((st.data ?? []) as Row[]).map(mapStaff),
  };
}

export async function createAgencyByEasyDunya(args: {
  name: string;
  address: string;
  city: string;
  email: string;
  login: string;
  adminName: string;
  phone?: string;
}): Promise<{ error?: string; login?: string; password?: string }> {
  const { data, error } = await supabase.functions.invoke("admin-create-agency", { body: args });
  if (error) return { error: await functionErrorMessage(error, "Impossible de créer l'agence.") };
  const res = data as { error?: string; login?: string; password?: string };
  if (res?.error) return { error: res.error };
  return { login: res.login, password: res.password };
}

export async function setAgencyStatus(id: string, status: Agency["status"]): Promise<void> {
  const { error } = await supabase.from("agencies").update({ status }).eq("id", id);
  if (error) throw rpcError(error, "Impossible de modifier le statut.");
}

export async function resetStaffPasswordByEasyDunya(staffId: string): Promise<{ login: string; password: string }> {
  const { data, error } = await supabase.functions.invoke("agency-staff", {
    body: { action: "reset_password", id: staffId },
  });
  if (error) throw new Error(await functionErrorMessage(error, "Impossible de réinitialiser le mot de passe."));
  return data as { login: string; password: string };
}

// ---------------------------------------------------------------------
// Responsable d'agence
// ---------------------------------------------------------------------
export async function saveAgencyProfile(patch: Partial<Agency>): Promise<void> {
  const s = assertAdmin();
  const row: Row = {};
  if (patch.name !== undefined) row.name = patch.name;
  if (patch.contact !== undefined) row.contact = patch.contact;
  if (patch.address !== undefined) row.address = patch.address;
  if (patch.city !== undefined) row.city = patch.city;
  if (patch.phone !== undefined) row.phone = patch.phone;
  if (patch.whatsapp !== undefined) row.whatsapp = patch.whatsapp;
  if (patch.email !== undefined) row.email = patch.email;
  if (patch.logo !== undefined) row.logo = patch.logo;
  if (patch.cancelHours !== undefined) row.cancel_hours = patch.cancelHours;
  if (patch.cancelFee !== undefined) row.cancel_fee = patch.cancelFee;
  if (patch.twoFA !== undefined) row.two_fa = patch.twoFA;
  const { error } = await agencySupabase.from("agencies").update(row).eq("id", s.agencyId);
  if (error) throw rpcError(error, "Enregistrement impossible.");
  await refreshAgency(true);
}

export async function upsertVehicle(
  v: Omit<AgencyVehicle, "id" | "agencyId"> & { id?: string }
): Promise<void> {
  const s = assertAdmin();
  const id = v.id ?? null;
  const future = db.trips.filter(
    (t) => id && t.vehicleId === id && t.status === "publie" && new Date(t.departAt).getTime() > Date.now()
  );
  if (future.length && (!v.active || !v.available)) {
    throw new Error("Impossible : véhicule affecté à un départ à venir.");
  }
  const occupied = future.reduce((m, t) => Math.max(m, t.seats - freeSeatCount(db, t)), 0);
  if (v.seats < occupied) throw new Error("Places inférieures aux sièges déjà réservés.");
  const row = {
    agency_id: s.agencyId,
    brand: v.brand,
    model: v.model,
    plate: v.plate,
    seats: v.seats,
    year: v.year || null,
    available: v.available,
    active: v.active,
  };
  const { error } = id
    ? await agencySupabase.from("agency_vehicles").update(row).eq("id", id)
    : await agencySupabase.from("agency_vehicles").insert(row);
  if (error) throw rpcError(error, "Enregistrement du véhicule impossible.");
  await refreshAgency(true);
}

export async function upsertDriver(
  d: Omit<AgencyDriver, "id" | "agencyId"> & { id?: string }
): Promise<void> {
  const s = assertAdmin();
  const id = d.id ?? null;
  const future = db.trips.some(
    (t) => id && t.driverId === id && t.status === "publie" && new Date(t.departAt).getTime() > Date.now()
  );
  if (future && !d.active) throw new Error("Impossible : chauffeur affecté à un départ à venir.");
  const row = {
    agency_id: s.agencyId,
    first: d.first,
    last: d.last,
    phone: d.phone,
    photo: d.photo,
    vehicle_id: d.vehicleId,
    active: d.active,
  };
  const { error } = id
    ? await agencySupabase.from("agency_drivers").update(row).eq("id", id)
    : await agencySupabase.from("agency_drivers").insert(row);
  if (error) throw rpcError(error, "Enregistrement du chauffeur impossible.");
  await refreshAgency(true);
}

export async function upsertPoint(
  p: Omit<AgencyPoint, "id" | "agencyId"> & { id?: string }
): Promise<void> {
  const s = assertAdmin();
  const row = { agency_id: s.agencyId, name: p.name, address: p.address, phone: p.phone, active: p.active };
  const { error } = p.id
    ? await agencySupabase.from("agency_points").update(row).eq("id", p.id)
    : await agencySupabase.from("agency_points").insert(row);
  if (error) throw rpcError(error, "Enregistrement impossible.");
  await refreshAgency(true);
}

/**
 * Crée ou modifie un employé. À la création, renvoie le mot de passe
 * temporaire généré par le serveur (à remettre à l'employé).
 */
export async function upsertStaff(args: {
  id?: string;
  name: string;
  login: string;
  email: string;
  role: AgencyStaffRole;
  perms: AgencyPerm[];
  active: boolean;
}): Promise<{ login?: string; password?: string }> {
  assertAdmin();
  const body = args.id
    ? { action: "update", id: args.id, name: args.name, email: args.email, role: args.role, perms: args.perms, active: args.active }
    : { action: "create", name: args.name, login: args.login.trim().toLowerCase(), email: args.email, role: args.role, perms: args.perms, active: args.active };
  const { data, error } = await agencySupabase.functions.invoke("agency-staff", { body });
  if (error) throw new Error(await functionErrorMessage(error, "Enregistrement de l'employé impossible."));
  await refreshAgency(true);
  const res = (data ?? {}) as { login?: string; password?: string };
  return { login: res.login, password: res.password };
}

export async function resetStaffPassword(staffId: string): Promise<{ login: string; password: string }> {
  assertAdmin();
  const { data, error } = await agencySupabase.functions.invoke("agency-staff", {
    body: { action: "reset_password", id: staffId },
  });
  if (error) throw new Error(await functionErrorMessage(error, "Impossible de réinitialiser le mot de passe."));
  await refreshAgency(true);
  return data as { login: string; password: string };
}

export async function publishTrip(
  args: Omit<AgencyTrip, "id" | "agencyId" | "status"> & { id?: string }
): Promise<void> {
  const s = assertAdmin();
  const vehicle = db.vehicles.find((v) => v.id === args.vehicleId && v.agencyId === s.agencyId);
  if (!vehicle || !vehicle.active || !vehicle.available) throw new Error("Véhicule indisponible.");
  if (args.seats < 1 || args.seats > vehicle.seats) throw new Error("Nombre de places invalide.");
  if (new Date(args.departAt).getTime() < Date.now()) throw new Error("Date/heure dans le passé.");
  const sameAgency = db.trips.filter((t) => t.agencyId === s.agencyId && t.id !== args.id && t.status === "publie");
  if (sameAgency.some((t) => t.vehicleId === args.vehicleId && sameDay(t.departAt, args.departAt))) {
    throw new Error("Ce véhicule a déjà un départ ce jour-là.");
  }
  if (args.driverId && sameAgency.some((t) => t.driverId === args.driverId && sameDay(t.departAt, args.departAt))) {
    throw new Error("Ce chauffeur a déjà un départ ce jour-là.");
  }
  if (args.fromCityId === args.toCityId) throw new Error("Ville d'arrivée identique au départ.");
  const existing = args.id ? db.trips.find((t) => t.id === args.id) : null;
  if (existing && args.seats < existing.seats - freeSeatCount(db, existing)) {
    throw new Error("Places inférieures aux sièges déjà occupés.");
  }
  const stops = args.stops && args.stops.length >= 3 ? args.stops : null;
  const row = {
    agency_id: s.agencyId,
    from_city_id: args.fromCityId,
    to_city_id: args.toCityId,
    from_name: args.fromName,
    to_name: args.toName,
    depart_at: new Date(args.departAt).toISOString(),
    price: args.price,
    vehicle_id: args.vehicleId,
    driver_id: args.driverId,
    seats: args.seats,
    meeting: args.meeting,
    notes: args.notes,
    stops,
    fares: stops ? args.fares : null,
  };
  const { error } = existing
    ? await agencySupabase.from("agency_trips").update(row).eq("id", existing.id)
    : await agencySupabase.from("agency_trips").insert({ ...row, status: "publie" });
  if (error) throw rpcError(error, "Publication du départ impossible.");
  await refreshAgency(true);
}

export async function cancelTrip(tripId: string, reason: string): Promise<void> {
  assertAdmin();
  const { error } = await agencySupabase.rpc("agency_cancel_trip", { p_trip_id: tripId, p_reason: reason });
  if (error) throw rpcError(error, "Annulation du départ impossible.");
  await refreshAgency(true);
}

// ---------------------------------------------------------------------
// Ventes et embarquement (fonctions SQL : droits + verrou + prix côté serveur)
// ---------------------------------------------------------------------
export async function sellSeats(args: {
  tripId: string;
  seatNos: number[];
  passenger: string;
  phone: string;
  pay: AgencyPayStatus;
  payMethod: AgencyPayMethod | null;
  fromIdx?: number;
  toIdx?: number;
}): Promise<AgencyBooking> {
  scopedStaff();
  const { data, error } = await agencySupabase.rpc("agency_sell_seats", {
    p_trip_id: args.tripId,
    p_seat_nos: args.seatNos,
    p_passenger: args.passenger.trim(),
    p_phone: args.phone.replace(/\D/g, "").slice(0, 8),
    p_pay: args.pay,
    p_pay_method: args.pay === "a_payer" ? null : args.payMethod,
    p_from: args.fromIdx ?? 0,
    p_to: args.toIdx ?? null,
  });
  if (error) throw rpcError(error, "Vente impossible.");
  await refreshAgency(true);
  const row = (Array.isArray(data) ? data[0] : data) as Row;
  return db.bookings.find((b) => b.id === str(row?.id)) ?? mapBooking(row);
}

export async function bookFromApp(args: {
  tripId: string;
  seatNos?: number[];
  seats?: number;
  passenger: string;
  phone: string;
  fromIdx?: number;
  toIdx?: number;
}): Promise<AgencyBooking> {
  const trip = db.trips.find((t) => t.id === args.tripId);
  const { data, error } = await supabase.rpc("agency_book_from_app", {
    p_trip_id: args.tripId,
    p_passenger: args.passenger.trim(),
    p_phone: args.phone.replace(/\D/g, "").slice(0, 8),
    p_seats: args.seatNos?.length || args.seats || 1,
    p_seat_nos: args.seatNos && args.seatNos.length ? args.seatNos : null,
    p_from: args.fromIdx ?? 0,
    p_to: args.toIdx ?? null,
  });
  if (error) throw rpcError(error, "Réservation impossible.");
  const row = (Array.isArray(data) ? data[0] : data) as Row;
  void refreshAgency(true);
  return {
    ...mapBooking(row),
    agencyId: trip?.agencyId ?? "",
    tripId: args.tripId,
    fromIdx: args.fromIdx ?? 0,
    toIdx: args.toIdx ?? (trip?.stops?.length ? trip.stops.length - 1 : 1),
    passenger: args.passenger.trim(),
    phone: args.phone.replace(/\D/g, "").slice(0, 8),
    seats: (row?.seat_nos as number[] | undefined)?.length ?? 1,
    channel: "app",
    pay: "a_payer",
    createdAt: new Date().toISOString(),
  };
}

export async function cancelBooking(id: string, reason: string): Promise<void> {
  scopedStaff();
  const { error } = await agencySupabase.rpc("agency_cancel_booking", { p_id: id, p_reason: reason });
  if (error) throw rpcError(error, "Annulation impossible.");
  await refreshAgency(true);
}

export type BoardResult =
  | "ok"
  | "used"
  | "unpaid"
  | "wrong_day"
  | "cancelled"
  | "other_agency"
  | "unknown";

export async function inspectTicket(
  code: string
): Promise<{ result: BoardResult; booking?: AgencyBooking; trip?: AgencyTrip }> {
  const s = scopedStaff();
  if (!hasPerm(s, "embarquement")) throw new Error("Autorisation insuffisante.");
  const c = code.trim().toUpperCase();
  let booking = db.bookings.find((b) => b.code.toUpperCase() === c && b.agencyId === s.agencyId);
  if (!booking) {
    await refreshAgency(true);
    booking = db.bookings.find((b) => b.code.toUpperCase() === c && b.agencyId === s.agencyId);
  }
  if (!booking) {
    const { data: exists } = await agencySupabase.rpc("agency_ticket_exists", { p_code: c });
    return { result: exists === true ? "other_agency" : "unknown" };
  }
  const trip = db.trips.find((t) => t.id === booking!.tripId);
  if (booking.status === "annulee" || trip?.status === "annule") return { result: "cancelled", booking, trip };
  if (booking.boarded) return { result: "used", booking, trip };
  const today = new Date().toDateString();
  if (trip && new Date(trip.departAt).toDateString() !== today) return { result: "wrong_day", booking, trip };
  if (booking.pay === "a_payer" || booking.status === "attente") return { result: "unpaid", booking, trip };
  return { result: "ok", booking, trip };
}

export async function boardTicket(id: string, collectPay?: AgencyPayMethod): Promise<void> {
  scopedStaff();
  const { error } = await agencySupabase.rpc("agency_board_ticket", {
    p_id: id,
    p_collect_pay: collectPay ?? null,
  });
  if (error) throw rpcError(error, "Embarquement impossible.");
  await refreshAgency(true);
}

export async function findAgencyBookingByCode(code: string): Promise<{
  booking: AgencyBooking;
  trip: AgencyTrip;
  agency: Agency;
} | null> {
  const client = currentStaff() ? agencySupabase : supabase;
  const { data, error } = await client.rpc("get_agency_booking_by_code", { p_code: code.trim() });
  if (error) throw rpcError(error, "Recherche impossible.");
  if (!data) return null;
  const d = data as { booking: Row; trip: Row; agency: Row };
  return { booking: mapBooking(d.booking), trip: mapTrip(d.trip), agency: mapAgency(d.agency) };
}

export function visibleBookings(): AgencyBooking[] {
  const s = currentStaff();
  if (!s) return [];
  return db.bookings.filter((b) => b.agencyId === s.agencyId && !b.id.startsWith("pub-"));
}
