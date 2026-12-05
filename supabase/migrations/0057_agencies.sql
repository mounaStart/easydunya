-- =====================================================================
-- 0057_agencies.sql
-- Espace agence côté serveur (remplace la démo stockée dans le navigateur).
--   • Comptes : vrais utilisateurs Supabase Auth (login@agence.easydunya.app),
--     créés par l'admin Easy Dunya (fonction admin-create-agency) puis par le
--     responsable d'agence (fonction agency-staff).
--   • Chaque employé ne voit que les données de son agence (RLS).
--   • Ventes, annulations et embarquement : fonctions SQL qui vérifient les
--     droits de l'employé, verrouillent le départ et calculent le prix.
-- =====================================================================

create extension if not exists pgcrypto with schema extensions;

-- ---------------------------------------------------------------------
-- Tables
-- ---------------------------------------------------------------------
create table if not exists public.agencies (
  id           uuid primary key default gen_random_uuid(),
  name         text not null,
  slug         text not null unique,
  contact      text,
  address      text not null default '',
  city         text not null default 'Nouakchott',
  phone        text,
  whatsapp     text,
  email        text,
  logo         text,
  cancel_hours integer not null default 3 check (cancel_hours >= 0),
  cancel_fee   integer not null default 20 check (cancel_fee between 0 and 100),
  two_fa       boolean not null default false,
  status       text not null default 'approved' check (status in ('pending', 'approved', 'suspended')),
  created_at   timestamptz not null default now()
);

create table if not exists public.agency_staff (
  id                   uuid primary key references auth.users(id) on delete cascade,
  agency_id            uuid not null references public.agencies(id) on delete cascade,
  login                text not null unique check (login ~ '^[a-z0-9][a-z0-9._-]{1,39}$'),
  email                text,
  name                 text not null,
  role                 text not null check (role in ('admin', 'agent')),
  point_id             text not null default 'principal',
  perms                text[] not null default '{}',
  active               boolean not null default true,
  must_change_password boolean not null default true,
  last_login           timestamptz,
  created_at           timestamptz not null default now()
);
create index if not exists agency_staff_agency_idx on public.agency_staff (agency_id);

create table if not exists public.agency_points (
  id        uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  name      text not null,
  address   text not null default '',
  phone     text,
  active    boolean not null default true
);

create table if not exists public.agency_vehicles (
  id        uuid primary key default gen_random_uuid(),
  agency_id uuid not null references public.agencies(id) on delete cascade,
  brand     text not null,
  model     text not null default '',
  plate     text not null,
  seats     integer not null check (seats between 1 and 100),
  year      integer,
  available boolean not null default true,
  active    boolean not null default true
);
create index if not exists agency_vehicles_agency_idx on public.agency_vehicles (agency_id);

create table if not exists public.agency_drivers (
  id         uuid primary key default gen_random_uuid(),
  agency_id  uuid not null references public.agencies(id) on delete cascade,
  first      text not null,
  last       text not null default '',
  phone      text not null default '',
  photo      text,
  vehicle_id uuid references public.agency_vehicles(id) on delete set null,
  active     boolean not null default true
);
create index if not exists agency_drivers_agency_idx on public.agency_drivers (agency_id);

create table if not exists public.agency_trips (
  id           uuid primary key default gen_random_uuid(),
  agency_id    uuid not null references public.agencies(id) on delete cascade,
  from_city_id text not null,
  to_city_id   text not null,
  from_name    text not null,
  to_name      text not null,
  depart_at    timestamptz not null,
  price        integer not null check (price >= 0),
  vehicle_id   uuid not null references public.agency_vehicles(id),
  driver_id    uuid references public.agency_drivers(id) on delete set null,
  seats        integer not null check (seats between 1 and 100),
  meeting      text not null default '',
  notes        text,
  status       text not null default 'publie' check (status in ('publie', 'annule')),
  stops        jsonb,
  fares        jsonb,
  created_at   timestamptz not null default now()
);
create index if not exists agency_trips_agency_idx on public.agency_trips (agency_id, depart_at);
create index if not exists agency_trips_public_idx on public.agency_trips (status, depart_at);

create table if not exists public.agency_bookings (
  id                uuid primary key default gen_random_uuid(),
  code              text not null unique,
  agency_id         uuid not null references public.agencies(id) on delete cascade,
  trip_id           uuid not null references public.agency_trips(id) on delete cascade,
  from_idx          integer not null,
  to_idx            integer not null,
  passenger         text not null,
  phone             text not null default '',
  seats             integer not null check (seats >= 1),
  seat_nos          integer[] not null,
  total             integer not null check (total >= 0),
  channel           text not null check (channel in ('app', 'guichet', 'sous')),
  point_id          text not null default 'principal',
  agent_id          uuid references public.agency_staff(id) on delete set null,
  passenger_user_id uuid references auth.users(id) on delete set null,
  status            text not null check (status in ('attente', 'confirmee', 'annulee', 'terminee')),
  pay               text not null check (pay in ('paye', 'a_payer', 'rembourse', 'rembourse_partiel', 'sans')),
  pay_method        text check (pay_method in ('especes', 'bankily', 'masrvi', 'sedad')),
  created_at        timestamptz not null default now(),
  boarded           boolean not null default false,
  boarded_at        timestamptz,
  refund            integer,
  cancel_reason     text,
  cancelled_at      timestamptz,
  check (to_idx > from_idx and from_idx >= 0)
);
create index if not exists agency_bookings_trip_idx on public.agency_bookings (trip_id);
create index if not exists agency_bookings_agency_idx on public.agency_bookings (agency_id, created_at desc);

-- ---------------------------------------------------------------------
-- Fonctions d'aide (droits de l'utilisateur connecté)
-- ---------------------------------------------------------------------
create or replace function public.my_agency_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select s.agency_id
  from public.agency_staff s
  join public.agencies a on a.id = s.agency_id
  where s.id = auth.uid() and s.active and a.status = 'approved';
$$;

create or replace function public.my_agency_is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.agency_staff s
    join public.agencies a on a.id = s.agency_id
    where s.id = auth.uid() and s.active and a.status = 'approved' and s.role = 'admin'
  );
$$;

create or replace function public.my_agency_has_perm(p_perm text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.agency_staff s
    join public.agencies a on a.id = s.agency_id
    where s.id = auth.uid() and s.active and a.status = 'approved'
      and (s.role = 'admin' or p_perm = any (s.perms))
  );
$$;

create or replace function public.is_platform_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(public.current_role_safe()::text, '') = 'admin';
$$;

revoke all on function public.my_agency_id() from public;
revoke all on function public.my_agency_is_admin() from public;
revoke all on function public.my_agency_has_perm(text) from public;
revoke all on function public.is_platform_admin() from public;
grant execute on function public.my_agency_id() to anon, authenticated;
grant execute on function public.my_agency_is_admin() to anon, authenticated;
grant execute on function public.my_agency_has_perm(text) to anon, authenticated;
grant execute on function public.is_platform_admin() to anon, authenticated;

create or replace function public.agency_trip_last_idx(p_stops jsonb)
returns integer
language sql
immutable
as $$
  select case
    when p_stops is not null and jsonb_typeof(p_stops) = 'array' and jsonb_array_length(p_stops) >= 2
      then (select max((s ->> 'index')::int) from jsonb_array_elements(p_stops) s)
    else 1
  end;
$$;

create or replace function public.agency_booking_code(p_slug text)
returns text
language plpgsql
volatile
set search_path = public
as $$
declare
  alphabet constant text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
  prefix text := rpad(left(upper(regexp_replace(coalesce(p_slug, ''), '[^a-zA-Z]', '', 'g')), 3), 3, 'X');
  bytes bytea;
  tail text;
  i int;
begin
  if prefix = 'XXX' then prefix := 'AGN'; end if;
  loop
    bytes := extensions.gen_random_bytes(5);
    tail := '';
    for i in 0..4 loop
      tail := tail || substr(alphabet, (get_byte(bytes, i) % length(alphabet)) + 1, 1);
    end loop;
    exit when not exists (select 1 from public.agency_bookings where code = 'ED-' || prefix || '-' || tail);
  end loop;
  return 'ED-' || prefix || '-' || tail;
end;
$$;

revoke all on function public.agency_booking_code(text) from public, anon, authenticated;

-- ---------------------------------------------------------------------
-- Gardes (triggers)
-- ---------------------------------------------------------------------
create or replace function public.tg_agencies_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if public.is_platform_admin()
     or coalesce(nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role', '') = 'service_role'
     or current_setting('request.jwt.claims', true) is null then
    return new;
  end if;
  if new.status is distinct from old.status or new.slug is distinct from old.slug or new.id is distinct from old.id then
    raise exception 'Seul Easy Dunya peut modifier le statut ou l''identifiant de l''agence.' using errcode = '42501';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_agencies_guard on public.agencies;
create trigger trg_agencies_guard before update on public.agencies
  for each row execute function public.tg_agencies_guard();

create or replace function public.tg_agency_trips_guard()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v public.agency_vehicles;
begin
  select * into v from public.agency_vehicles where id = new.vehicle_id;
  if v.id is null or v.agency_id <> new.agency_id then
    raise exception 'Véhicule introuvable pour cette agence.';
  end if;
  if new.seats > v.seats then
    raise exception 'Nombre de places supérieur à la capacité du véhicule.';
  end if;
  if new.driver_id is not null and not exists (
    select 1 from public.agency_drivers d where d.id = new.driver_id and d.agency_id = new.agency_id
  ) then
    raise exception 'Chauffeur introuvable pour cette agence.';
  end if;
  if tg_op = 'UPDATE' and new.agency_id <> old.agency_id then
    raise exception 'Changement d''agence interdit.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_agency_trips_guard on public.agency_trips;
create trigger trg_agency_trips_guard before insert or update on public.agency_trips
  for each row execute function public.tg_agency_trips_guard();

create or replace function public.tg_agency_same_agency()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'UPDATE' and new.agency_id <> old.agency_id then
    raise exception 'Changement d''agence interdit.';
  end if;
  return new;
end;
$$;

drop trigger if exists trg_agency_vehicles_same on public.agency_vehicles;
create trigger trg_agency_vehicles_same before update on public.agency_vehicles
  for each row execute function public.tg_agency_same_agency();
drop trigger if exists trg_agency_drivers_same on public.agency_drivers;
create trigger trg_agency_drivers_same before update on public.agency_drivers
  for each row execute function public.tg_agency_same_agency();
drop trigger if exists trg_agency_points_same on public.agency_points;
create trigger trg_agency_points_same before update on public.agency_points
  for each row execute function public.tg_agency_same_agency();

-- ---------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------
alter table public.agencies        enable row level security;
alter table public.agency_staff    enable row level security;
alter table public.agency_points   enable row level security;
alter table public.agency_vehicles enable row level security;
alter table public.agency_drivers  enable row level security;
alter table public.agency_trips    enable row level security;
alter table public.agency_bookings enable row level security;

revoke all on public.agencies, public.agency_staff, public.agency_points, public.agency_vehicles,
  public.agency_drivers, public.agency_trips, public.agency_bookings from public, anon, authenticated;

grant select on public.agencies to anon, authenticated;
grant update (name, contact, address, city, phone, whatsapp, email, logo, cancel_hours, cancel_fee, two_fa, status)
  on public.agencies to authenticated;
grant select on public.agency_staff to authenticated;
grant select, insert, update on public.agency_points, public.agency_vehicles, public.agency_drivers to authenticated;
grant select on public.agency_trips to anon, authenticated;
grant insert, update on public.agency_trips to authenticated;
grant select on public.agency_bookings to authenticated;

drop policy if exists "agencies: read" on public.agencies;
create policy "agencies: read" on public.agencies for select
  using (status = 'approved' or id = (select public.my_agency_id()) or (select public.is_platform_admin()));
drop policy if exists "agencies: update" on public.agencies;
create policy "agencies: update" on public.agencies for update
  using ((select public.is_platform_admin()) or (id = (select public.my_agency_id()) and (select public.my_agency_is_admin())))
  with check ((select public.is_platform_admin()) or (id = (select public.my_agency_id()) and (select public.my_agency_is_admin())));

drop policy if exists "agency_staff: read" on public.agency_staff;
create policy "agency_staff: read" on public.agency_staff for select
  using (agency_id = (select public.my_agency_id()) or id = (select auth.uid()) or (select public.is_platform_admin()));

do $$
declare
  t text;
begin
  foreach t in array array['agency_points', 'agency_vehicles', 'agency_drivers'] loop
    execute format('drop policy if exists "%1$s: read" on public.%1$I', t);
    execute format(
      'create policy "%1$s: read" on public.%1$I for select using (agency_id = (select public.my_agency_id()) or (select public.is_platform_admin()))', t);
    execute format('drop policy if exists "%1$s: insert" on public.%1$I', t);
    execute format(
      'create policy "%1$s: insert" on public.%1$I for insert with check (agency_id = (select public.my_agency_id()) and (select public.my_agency_is_admin()))', t);
    execute format('drop policy if exists "%1$s: update" on public.%1$I', t);
    execute format(
      'create policy "%1$s: update" on public.%1$I for update using (agency_id = (select public.my_agency_id()) and (select public.my_agency_is_admin())) with check (agency_id = (select public.my_agency_id()))', t);
  end loop;
end;
$$;

drop policy if exists "agency_trips: read" on public.agency_trips;
create policy "agency_trips: read" on public.agency_trips for select
  using (
    (status = 'publie' and exists (select 1 from public.agencies a where a.id = agency_id and a.status = 'approved'))
    or agency_id = (select public.my_agency_id())
    or (select public.is_platform_admin())
  );
drop policy if exists "agency_trips: insert" on public.agency_trips;
create policy "agency_trips: insert" on public.agency_trips for insert
  with check (agency_id = (select public.my_agency_id()) and (select public.my_agency_is_admin()) and status = 'publie');
drop policy if exists "agency_trips: update" on public.agency_trips;
create policy "agency_trips: update" on public.agency_trips for update
  using (agency_id = (select public.my_agency_id()) and (select public.my_agency_is_admin()))
  with check (agency_id = (select public.my_agency_id()));

drop policy if exists "agency_bookings: read" on public.agency_bookings;
create policy "agency_bookings: read" on public.agency_bookings for select
  using (agency_id = (select public.my_agency_id()) or (select public.is_platform_admin()));

-- ---------------------------------------------------------------------
-- Données publiques sans informations personnelles
-- ---------------------------------------------------------------------
create or replace function public.agency_public_seats()
returns table (trip_id uuid, from_idx integer, to_idx integer, seat_nos integer[], channel text, status text)
language sql
stable
security definer
set search_path = public
as $$
  select b.trip_id, b.from_idx, b.to_idx, b.seat_nos, b.channel, b.status
  from public.agency_bookings b
  join public.agency_trips t on t.id = b.trip_id
  join public.agencies a on a.id = t.agency_id
  where t.status = 'publie'
    and a.status = 'approved'
    and t.depart_at > now() - interval '1 day'
    and b.status in ('attente', 'confirmee', 'terminee');
$$;

create or replace function public.agency_public_vehicles()
returns table (id uuid, agency_id uuid, brand text, model text, plate text, seats integer)
language sql
stable
security definer
set search_path = public
as $$
  select distinct v.id, v.agency_id, v.brand, v.model, v.plate, v.seats
  from public.agency_vehicles v
  join public.agency_trips t on t.vehicle_id = v.id
  join public.agencies a on a.id = t.agency_id
  where t.status = 'publie' and a.status = 'approved' and t.depart_at > now() - interval '1 day';
$$;

revoke all on function public.agency_public_seats() from public;
revoke all on function public.agency_public_vehicles() from public;
grant execute on function public.agency_public_seats() to anon, authenticated;
grant execute on function public.agency_public_vehicles() to anon, authenticated;

-- ---------------------------------------------------------------------
-- Ventes
-- ---------------------------------------------------------------------
create or replace function public.agency_insert_booking(
  p_trip public.agency_trips,
  p_seat_nos integer[],
  p_passenger text,
  p_phone text,
  p_from integer,
  p_to integer,
  p_channel text,
  p_status text,
  p_pay text,
  p_pay_method text,
  p_agent uuid
)
returns public.agency_bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  last_idx int := public.agency_trip_last_idx(p_trip.stops);
  nos int[];
  unit int;
  v_slug text;
  v_row public.agency_bookings;
begin
  if p_from < 0 or p_to > last_idx or p_to <= p_from then
    raise exception 'La descente doit être après la montée.';
  end if;
  select array_agg(distinct n order by n) into nos from unnest(p_seat_nos) n;
  if nos is null or cardinality(nos) = 0 then
    raise exception 'Aucune place choisie.';
  end if;
  if nos[1] < 1 or nos[cardinality(nos)] > p_trip.seats then
    raise exception 'Numéro de place invalide.';
  end if;
  if exists (
    select 1 from public.agency_bookings b
    where b.trip_id = p_trip.id
      and b.status in ('attente', 'confirmee', 'terminee')
      and b.from_idx < p_to and b.to_idx > p_from
      and b.seat_nos && nos
  ) then
    raise exception 'Une des places vient d''être vendue. Choisissez d''autres places.';
  end if;

  unit := coalesce((p_trip.fares ->> (p_from::text || '-' || p_to::text))::int, p_trip.price);
  select a.slug into v_slug from public.agencies a where a.id = p_trip.agency_id;

  insert into public.agency_bookings (
    code, agency_id, trip_id, from_idx, to_idx, passenger, phone, seats, seat_nos, total,
    channel, point_id, agent_id, passenger_user_id, status, pay, pay_method
  ) values (
    public.agency_booking_code(v_slug), p_trip.agency_id, p_trip.id, p_from, p_to,
    left(trim(p_passenger), 120), left(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 8),
    cardinality(nos), nos, unit * cardinality(nos),
    p_channel, case when p_channel = 'app' then 'app' else 'principal' end, p_agent,
    case when p_channel = 'app' then auth.uid() else null end,
    p_status, p_pay, case when p_pay = 'a_payer' then null else p_pay_method end
  )
  returning * into v_row;
  return v_row;
end;
$$;

revoke all on function public.agency_insert_booking(public.agency_trips, integer[], text, text, integer, integer, text, text, text, text, uuid)
  from public, anon, authenticated;

create or replace function public.agency_sell_seats(
  p_trip_id uuid,
  p_seat_nos integer[],
  p_passenger text,
  p_phone text,
  p_pay text,
  p_pay_method text,
  p_from integer default 0,
  p_to integer default null
)
returns public.agency_bookings
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.agency_trips;
begin
  if not public.my_agency_has_perm('vendre') then
    raise exception 'Autorisation insuffisante.' using errcode = '42501';
  end if;
  if p_pay not in ('paye', 'a_payer') then
    raise exception 'Mode de paiement invalide.';
  end if;
  select * into t from public.agency_trips
  where id = p_trip_id and agency_id = public.my_agency_id()
  for update;
  if t.id is null or t.status <> 'publie' then
    raise exception 'Départ indisponible.';
  end if;
  if t.depart_at < now() then
    raise exception 'Départ déjà passé.';
  end if;
  if coalesce(trim(p_passenger), '') = '' then
    raise exception 'Nom du passager requis.';
  end if;
  return public.agency_insert_booking(
    t, p_seat_nos, p_passenger, p_phone, coalesce(p_from, 0),
    coalesce(p_to, public.agency_trip_last_idx(t.stops)),
    'guichet', 'confirmee', p_pay, p_pay_method, auth.uid()
  );
end;
$$;

create or replace function public.agency_book_from_app(
  p_trip_id uuid,
  p_passenger text,
  p_phone text,
  p_seats integer default 1,
  p_seat_nos integer[] default null,
  p_from integer default 0,
  p_to integer default null
)
returns table (id uuid, code text, seat_nos integer[], total integer, status text)
language plpgsql
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  t public.agency_trips;
  f int;
  l int;
  nos int[];
  b public.agency_bookings;
begin
  if to_regprocedure('public.enforce_rate_limit(text,text,integer,integer,text)') is not null
     and to_regprocedure('public.request_ip()') is not null then
    execute 'select public.enforce_rate_limit($1, coalesce($2, public.request_ip()), $3, 3600, $4)'
      using case when auth.uid() is null then 'agency_booking_ip' else 'agency_booking_user' end,
            auth.uid()::text,
            case when auth.uid() is null then 5 else 10 end,
            'Trop de réservations en peu de temps. Réessayez dans une heure.';
  end if;

  if coalesce(trim(p_passenger), '') = '' or length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) < 8 then
    raise exception 'Nom et téléphone (8 chiffres) requis.';
  end if;

  select * into t from public.agency_trips where agency_trips.id = p_trip_id for update;
  if t.id is null or t.status <> 'publie' or t.depart_at < now()
     or not exists (select 1 from public.agencies a where a.id = t.agency_id and a.status = 'approved') then
    raise exception 'Départ indisponible.';
  end if;

  f := coalesce(p_from, 0);
  l := coalesce(p_to, public.agency_trip_last_idx(t.stops));

  if p_seat_nos is not null and cardinality(p_seat_nos) > 0 then
    nos := p_seat_nos;
  else
    if coalesce(p_seats, 0) < 1 or p_seats > 10 then
      raise exception 'Nombre de places invalide.';
    end if;
    select array_agg(n order by n) into nos
    from (
      select n from generate_series(1, t.seats) n
      where not exists (
        select 1 from public.agency_bookings x
        where x.trip_id = t.id
          and x.status in ('attente', 'confirmee', 'terminee')
          and x.from_idx < l and x.to_idx > f
          and n = any (x.seat_nos)
      )
      order by n
      limit p_seats
    ) s;
    if nos is null or cardinality(nos) < p_seats then
      raise exception 'Plus assez de places.';
    end if;
  end if;

  if cardinality(nos) > 10 then
    raise exception 'Nombre de places invalide.';
  end if;

  b := public.agency_insert_booking(t, nos, p_passenger, p_phone, f, l, 'app', 'attente', 'a_payer', null, null);
  return query select b.id, b.code, b.seat_nos, b.total, b.status;
end;
$$;

create or replace function public.agency_cancel_booking(p_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.agency_bookings;
  t public.agency_trips;
  a public.agencies;
  hours_left numeric;
  v_refund int;
  v_pay text;
begin
  if not public.my_agency_has_perm('annuler') then
    raise exception 'Autorisation insuffisante.' using errcode = '42501';
  end if;
  select * into b from public.agency_bookings where id = p_id and agency_id = public.my_agency_id() for update;
  if b.id is null then
    raise exception 'Réservation introuvable.';
  end if;
  if b.status not in ('attente', 'confirmee') then
    raise exception 'Réservation déjà clôturée.';
  end if;
  select * into t from public.agency_trips where id = b.trip_id;
  select * into a from public.agencies where id = b.agency_id;

  if b.pay <> 'paye' then
    v_refund := 0;
    v_pay := case when b.pay = 'a_payer' then 'sans' else b.pay end;
  else
    hours_left := extract(epoch from (t.depart_at - now())) / 3600;
    if hours_left >= a.cancel_hours then
      v_refund := b.total;
      v_pay := 'rembourse';
    else
      v_refund := round(b.total * (1 - a.cancel_fee / 100.0));
      v_pay := 'rembourse_partiel';
    end if;
  end if;

  update public.agency_bookings
     set status = 'annulee', pay = v_pay, refund = v_refund,
         cancel_reason = left(coalesce(p_reason, ''), 300), cancelled_at = now()
   where id = b.id;
end;
$$;

create or replace function public.agency_cancel_trip(p_trip_id uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  t public.agency_trips;
begin
  select * into t from public.agency_trips where id = p_trip_id for update;
  if t.id is null then
    raise exception 'Départ introuvable.';
  end if;
  if not (public.is_platform_admin() or (t.agency_id = public.my_agency_id() and public.my_agency_is_admin())) then
    raise exception 'Réservé à l''administrateur.' using errcode = '42501';
  end if;
  update public.agency_trips set status = 'annule' where id = t.id;
  update public.agency_bookings
     set status = 'annulee',
         pay = case when pay = 'paye' then 'rembourse' when pay = 'a_payer' then 'sans' else pay end,
         refund = case when pay = 'paye' then total else 0 end,
         cancel_reason = coalesce(nullif(left(coalesce(p_reason, ''), 300), ''), 'Départ annulé par l''agence'),
         cancelled_at = now()
   where trip_id = t.id and status in ('attente', 'confirmee');
end;
$$;

create or replace function public.agency_board_ticket(p_id uuid, p_collect_pay text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.agency_bookings;
begin
  if not public.my_agency_has_perm('embarquement') then
    raise exception 'Autorisation insuffisante.' using errcode = '42501';
  end if;
  if p_collect_pay is not null and p_collect_pay not in ('especes', 'bankily', 'masrvi', 'sedad') then
    raise exception 'Mode de paiement invalide.';
  end if;
  select * into b from public.agency_bookings where id = p_id and agency_id = public.my_agency_id() for update;
  if b.id is null then
    raise exception 'Billet introuvable.';
  end if;
  if b.status = 'annulee' then
    raise exception 'Billet annulé.';
  end if;
  if b.boarded then
    raise exception 'Billet déjà utilisé.';
  end if;
  update public.agency_bookings
     set boarded = true,
         boarded_at = now(),
         pay = case when p_collect_pay is not null then 'paye' else pay end,
         pay_method = coalesce(p_collect_pay, pay_method),
         status = case when p_collect_pay is not null and status = 'attente' then 'confirmee' else status end
   where id = b.id;
end;
$$;

-- Billet d'une autre agence : l'embarquement doit pouvoir le signaler sans
-- en voir le contenu.
create or replace function public.agency_ticket_exists(p_code text)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.my_agency_id() is not null
     and exists (select 1 from public.agency_bookings where code = upper(trim(p_code)));
$$;

create or replace function public.get_agency_booking_by_code(p_code text)
returns json
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_agency uuid;
  v_full boolean;
  v_out json;
begin
  if v_code !~ '^ED-[A-Z]{3}-[A-Z0-9]{5}$' then
    return null;
  end if;
  select b.agency_id into v_agency from public.agency_bookings b where b.code = v_code;
  v_full := public.is_platform_admin() or (v_agency is not null and v_agency = public.my_agency_id());
  if not v_full and to_regprocedure('public.enforce_rate_limit(text,text,integer,integer,text)') is not null then
    execute 'select public.enforce_rate_limit($1, coalesce($2, public.request_ip()), 30, 3600, $3)'
      using 'agency_code_lookup', auth.uid()::text, 'Trop de recherches. Réessayez dans une heure.';
  end if;
  if v_agency is null then
    return null;
  end if;

  select json_build_object(
    'booking', json_build_object(
      'id', b.id, 'code', b.code, 'agency_id', b.agency_id, 'trip_id', b.trip_id,
      'from_idx', b.from_idx, 'to_idx', b.to_idx, 'passenger', b.passenger,
      'phone', case when v_full then b.phone else repeat('•', greatest(length(b.phone) - 2, 0)) || right(b.phone, 2) end,
      'seats', b.seats, 'seat_nos', b.seat_nos, 'total', b.total, 'channel', b.channel,
      'status', b.status, 'pay', b.pay, 'pay_method', b.pay_method, 'created_at', b.created_at,
      'boarded', b.boarded, 'boarded_at', b.boarded_at, 'refund', b.refund,
      'cancel_reason', b.cancel_reason, 'cancelled_at', b.cancelled_at
    ),
    'trip', json_build_object(
      'id', t.id, 'agency_id', t.agency_id, 'from_city_id', t.from_city_id, 'to_city_id', t.to_city_id,
      'from_name', t.from_name, 'to_name', t.to_name, 'depart_at', t.depart_at, 'price', t.price,
      'vehicle_id', t.vehicle_id, 'driver_id', t.driver_id, 'seats', t.seats, 'meeting', t.meeting,
      'notes', t.notes, 'status', t.status, 'stops', t.stops, 'fares', t.fares
    ),
    'agency', json_build_object(
      'id', a.id, 'name', a.name, 'slug', a.slug, 'address', a.address, 'city', a.city,
      'phone', a.phone, 'whatsapp', a.whatsapp, 'email', a.email, 'logo', a.logo,
      'cancel_hours', a.cancel_hours, 'cancel_fee', a.cancel_fee, 'status', a.status,
      'created_at', a.created_at, 'contact', a.contact, 'two_fa', a.two_fa
    )
  ) into v_out
  from public.agency_bookings b
  join public.agency_trips t on t.id = b.trip_id
  join public.agencies a on a.id = b.agency_id
  where b.code = v_code;
  return v_out;
end;
$$;

create or replace function public.agency_touch_login()
returns void
language sql
security definer
set search_path = public
as $$
  update public.agency_staff set last_login = now() where id = auth.uid();
$$;

create or replace function public.agency_password_changed()
returns void
language sql
security definer
set search_path = public
as $$
  update public.agency_staff set must_change_password = false where id = auth.uid();
$$;

revoke all on function public.agency_sell_seats(uuid, integer[], text, text, text, text, integer, integer) from public;
revoke all on function public.agency_book_from_app(uuid, text, text, integer, integer[], integer, integer) from public;
revoke all on function public.agency_cancel_booking(uuid, text) from public;
revoke all on function public.agency_cancel_trip(uuid, text) from public;
revoke all on function public.agency_board_ticket(uuid, text) from public;
revoke all on function public.agency_ticket_exists(text) from public;
revoke all on function public.get_agency_booking_by_code(text) from public;
revoke all on function public.agency_touch_login() from public;
revoke all on function public.agency_password_changed() from public;

grant execute on function public.agency_sell_seats(uuid, integer[], text, text, text, text, integer, integer) to authenticated;
grant execute on function public.agency_book_from_app(uuid, text, text, integer, integer[], integer, integer) to anon, authenticated;
grant execute on function public.agency_cancel_booking(uuid, text) to authenticated;
grant execute on function public.agency_cancel_trip(uuid, text) to authenticated;
grant execute on function public.agency_board_ticket(uuid, text) to authenticated;
grant execute on function public.agency_ticket_exists(text) to authenticated;
grant execute on function public.get_agency_booking_by_code(text) to anon, authenticated;
grant execute on function public.agency_touch_login() to authenticated;
grant execute on function public.agency_password_changed() to authenticated;

-- Temps réel : départs et réservations (filtrés par la RLS ci-dessus).
do $$
declare
  t text;
begin
  foreach t in array array['agency_trips', 'agency_bookings', 'agencies'] loop
    if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
       and not exists (
         select 1 from pg_publication_tables
         where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = t
       ) then
      execute format('alter publication supabase_realtime add table public.%I', t);
    end if;
  end loop;
end;
$$;
