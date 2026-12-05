-- =====================================================================
-- 0060 — Verrouillage du flux réservation principal (bookings / ratings)
--
-- Faille critique (pentest) :
--   • INSERT : status/seats non bornés → insert confirmed + seats énormes
--   • UPDATE sans WITH CHECK → passager change trip_id + confirmed + seats
--     → adjust_trip_seats met seats_available à 0 sur n'importe quel trajet
--
-- Correctif (même modèle que l'espace agence) :
--   1. INSERT forcé en pending, seats entre 1 et 60, ≤ places dispo
--   2. Plus d'UPDATE client sur status/trip_id/seats (sauf admin)
--   3. Transitions chauffeur via driver_set_booking_status (FOR UPDATE)
--   4. Rate limit sur ces transitions
--   5. ratings liés à une réservation completed du passager connecté
-- Pré-requis : 0001, 0016, 0055. Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- 1. Plafond seats (remplace check seats > 0)
-- ---------------------------------------------------------------------
alter table public.bookings drop constraint if exists bookings_seats_check;
alter table public.bookings add constraint bookings_seats_check
  check (seats >= 1 and seats <= 60);

-- ---------------------------------------------------------------------
-- 2. INSERT : forcer pending + valider places sur le trajet
-- ---------------------------------------------------------------------
create or replace function public.tg_bookings_force_pending()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_avail integer;
  v_status text;
begin
  -- Jamais de confirmed à la création, même si le client le demande.
  new.status := 'pending';

  if new.seats is null or new.seats < 1 or new.seats > 60 then
    raise exception 'invalid_seats' using errcode = '22023';
  end if;

  select t.seats_available, t.status::text
    into v_avail, v_status
  from public.trips t
  where t.id = new.trip_id
  for update;

  if not found then
    raise exception 'trip_not_found' using errcode = 'P0002';
  end if;
  if v_status not in ('scheduled', 'in_progress') then
    raise exception 'trip_not_bookable' using errcode = 'P0001';
  end if;
  if new.seats > v_avail then
    raise exception 'not_enough_seats' using errcode = 'P0001';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_bookings_force_pending on public.bookings;
create trigger trg_bookings_force_pending
  before insert on public.bookings
  for each row execute function public.tg_bookings_force_pending();

drop policy if exists "bookings: open insert" on public.bookings;
create policy "bookings: open insert"
  on public.bookings for insert
  with check (
    status = 'pending'
    and seats >= 1 and seats <= 60
    and (
      (passenger_id is null and guest_name is not null and guest_phone is not null)
      or (passenger_id = auth.uid())
    )
  );

-- ---------------------------------------------------------------------
-- 3. UPDATE : plus d'écriture directe client (sauf admin)
--    Passager → passenger_cancel_booking ; chauffeur → driver_set_booking_status
-- ---------------------------------------------------------------------
drop policy if exists "bookings: update by stakeholder" on public.bookings;
drop policy if exists "bookings: admin update" on public.bookings;
create policy "bookings: admin update"
  on public.bookings for update
  using ((select public.current_role_safe()) = 'admin')
  with check ((select public.current_role_safe()) = 'admin');

-- adjust_trip_seats : si trip_id changeait encore (admin), corriger les deux trajets
create or replace function public.adjust_trip_seats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  delta integer := 0;
begin
  if TG_OP = 'INSERT' and new.status = 'confirmed' then
    update public.trips
       set seats_available = greatest(0, seats_available - new.seats)
     where id = new.trip_id;
  elsif TG_OP = 'DELETE' and old.status = 'confirmed' then
    update public.trips
       set seats_available = seats_available + old.seats
     where id = old.trip_id;
  elsif TG_OP = 'UPDATE' then
    if old.trip_id is distinct from new.trip_id then
      if old.status = 'confirmed' then
        update public.trips
           set seats_available = seats_available + old.seats
         where id = old.trip_id;
      end if;
      if new.status = 'confirmed' then
        update public.trips
           set seats_available = greatest(0, seats_available - new.seats)
         where id = new.trip_id;
      end if;
    else
      if old.status <> 'confirmed' and new.status = 'confirmed' then
        delta := -new.seats;
      elsif old.status = 'confirmed' and new.status <> 'confirmed' then
        delta := old.seats;
      elsif old.status = 'confirmed' and new.status = 'confirmed'
            and old.seats is distinct from new.seats then
        delta := old.seats - new.seats;
      end if;
      if delta <> 0 then
        update public.trips
           set seats_available = case
             when delta < 0 then greatest(0, seats_available + delta)
             else seats_available + delta
           end
         where id = new.trip_id;
      end if;
    end if;
  end if;
  return coalesce(new, old);
end;
$$;

drop trigger if exists bookings_adjust_seats on public.bookings;
create trigger bookings_adjust_seats
  after insert or update or delete on public.bookings
  for each row execute function public.adjust_trip_seats();

-- ---------------------------------------------------------------------
-- 4. RPC chauffeur : confirmer / refuser / annuler (verrou trajet)
-- ---------------------------------------------------------------------
create or replace function public.driver_set_booking_status(
  p_booking_id uuid,
  p_status public.booking_status
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_admin boolean := coalesce(public.current_role_safe()::text, '') = 'admin';
  v_b public.bookings%rowtype;
  v_t public.trips%rowtype;
begin
  if v_uid is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  -- Comparer en text : évite un cast de toute la liste IN vers l'enum
  -- (échoue si un libellé est absent d'un environnement partiel).
  if p_status::text not in ('confirmed', 'rejected', 'cancelled') then
    raise exception 'invalid_status' using errcode = '22023';
  end if;

  if not v_admin then
    perform public.enforce_rate_limit(
      'booking_status_update', v_uid::text, 60, 3600,
      'Trop de changements de réservation. Réessayez dans une heure.'
    );
  end if;

  select * into v_b from public.bookings where id = p_booking_id for update;
  if not found then
    raise exception 'booking_not_found' using errcode = 'P0002';
  end if;

  select * into v_t from public.trips where id = v_b.trip_id for update;
  if not found then
    raise exception 'trip_not_found' using errcode = 'P0002';
  end if;

  if not v_admin and v_t.driver_id is distinct from v_uid then
    raise exception 'not_allowed' using errcode = '42501';
  end if;

  if v_b.status in ('cancelled', 'completed') then
    raise exception 'already_closed' using errcode = 'P0001';
  end if;

  if p_status = 'confirmed' then
    if v_b.status <> 'pending' then
      raise exception 'invalid_transition' using errcode = 'P0001';
    end if;
    if v_t.status not in ('scheduled', 'in_progress') then
      raise exception 'trip_not_bookable' using errcode = 'P0001';
    end if;
    if v_t.seats_available < v_b.seats then
      raise exception 'not_enough_seats' using errcode = 'P0001';
    end if;
  elsif p_status in ('rejected', 'cancelled') then
    if v_b.status not in ('pending', 'confirmed') then
      raise exception 'invalid_transition' using errcode = 'P0001';
    end if;
  end if;

  update public.bookings
     set status = p_status
   where id = p_booking_id;
end;
$$;

revoke all on function public.driver_set_booking_status(uuid, public.booking_status)
  from public, anon;
grant execute on function public.driver_set_booking_status(uuid, public.booking_status)
  to authenticated;

-- Rate limit aussi sur l'annulation passager
create or replace function public.passenger_cancel_booking(
  p_booking_id uuid,
  p_reason text default null
) returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_booking record;
begin
  if auth.uid() is null then
    raise exception 'not_allowed';
  end if;

  if coalesce(public.current_role_safe()::text, '') <> 'admin' then
    perform public.enforce_rate_limit(
      'booking_status_update', auth.uid()::text, 60, 3600,
      'Trop de changements de réservation. Réessayez dans une heure.'
    );
  end if;

  select b.id, b.passenger_id, b.status, b.trip_id, t.status as trip_status
    into v_booking
    from public.bookings b
    join public.trips t on t.id = b.trip_id
   where b.id = p_booking_id
   for update of b;

  if not found then
    raise exception 'booking_not_found';
  end if;

  if v_booking.passenger_id is distinct from auth.uid() then
    raise exception 'not_allowed';
  end if;

  if v_booking.status in ('cancelled', 'completed') then
    raise exception 'already_closed';
  end if;

  if v_booking.trip_status in ('in_progress', 'completed', 'cancelled') then
    raise exception 'trip_already_started';
  end if;

  if v_booking.status = 'confirmed' and (p_reason is null or trim(p_reason) = '') then
    raise exception 'reason_required';
  end if;

  update public.bookings
     set status = 'cancelled',
         cancel_reason = nullif(trim(p_reason), '')
   where id = p_booking_id;
end;
$$;

revoke all on function public.passenger_cancel_booking(uuid, text) from public, anon;
grant execute on function public.passenger_cancel_booking(uuid, text) to authenticated;

-- ---------------------------------------------------------------------
-- 5. Ratings : lier à une réservation completed du passager ; dériver driver/trip
-- ---------------------------------------------------------------------
create or replace function public.tg_ratings_bind_booking()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_passenger uuid;
  v_status public.booking_status;
  v_trip uuid;
  v_driver uuid;
begin
  if auth.uid() is null then
    raise exception 'Connexion requise.' using errcode = '42501';
  end if;

  select b.passenger_id, b.status, b.trip_id, t.driver_id
    into v_passenger, v_status, v_trip, v_driver
  from public.bookings b
  join public.trips t on t.id = b.trip_id
  where b.id = new.booking_id;

  if not found then
    raise exception 'booking_not_found' using errcode = 'P0002';
  end if;
  if v_passenger is distinct from auth.uid() then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_status <> 'completed' then
    raise exception 'trip_not_completed' using errcode = 'P0001';
  end if;

  new.passenger_id := auth.uid();
  new.trip_id := v_trip;
  new.driver_id := v_driver;
  return new;
end;
$$;

drop trigger if exists trg_ratings_bind_booking on public.ratings;
create trigger trg_ratings_bind_booking
  before insert on public.ratings
  for each row execute function public.tg_ratings_bind_booking();

drop policy if exists "ratings: passenger insert own" on public.ratings;
create policy "ratings: passenger insert own"
  on public.ratings for insert
  with check (
    passenger_id = auth.uid()
    and exists (
      select 1
      from public.bookings b
      join public.trips t on t.id = b.trip_id
      where b.id = booking_id
        and b.passenger_id = auth.uid()
        and b.status = 'completed'
        and b.trip_id = trip_id
        and t.driver_id = driver_id
    )
  );
