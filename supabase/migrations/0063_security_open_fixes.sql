-- =====================================================================
-- 0063 — Correctifs findings ouverts (H1/H2/M2/M3/M4/M5 + clear pwd flag)
-- Pré-requis : 0060–0062. Idempotente.
-- =====================================================================

-- ---------------------------------------------------------------------
-- M3 — Rate limit : échec fermé si clé (souvent IP) absente
-- ---------------------------------------------------------------------
create or replace function public.enforce_rate_limit(
  p_bucket text,
  p_key text,
  p_max integer,
  p_window_seconds integer,
  p_message text default 'Trop de tentatives. Réessayez plus tard.'
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  hits integer;
begin
  if p_key is null or p_key = '' then
    raise exception 'Identifiant de limitation manquant.' using errcode = 'P0001';
  end if;

  perform pg_advisory_xact_lock(
    hashtext('rl:' || p_bucket),
    hashtext(p_key)
  );

  select count(*) into hits
  from public.rate_limit_hits
  where bucket = p_bucket
    and key = p_key
    and created_at > now() - make_interval(secs => p_window_seconds);

  if hits >= p_max then
    raise exception '%', p_message using errcode = 'PT429';
  end if;

  insert into public.rate_limit_hits (bucket, key) values (p_bucket, p_key);

  if random() < 0.01 then
    delete from public.rate_limit_hits where created_at < now() - interval '2 days';
  end if;
end;
$$;

revoke all on function public.enforce_rate_limit(text, text, integer, integer, text)
  from public, anon, authenticated;

-- is_phone_taken : clé = uid ou IP (plus de skip silencieux)
create or replace function public.is_phone_taken(p_phone text)
returns boolean
language plpgsql
volatile
security definer
set search_path = public
as $$
begin
  if not public.rate_limit_exempt() then
    perform public.enforce_rate_limit(
      'is_phone_taken',
      coalesce(auth.uid()::text, public.request_ip()),
      20, 3600,
      'Trop de vérifications de numéro. Réessayez dans une heure.'
    );
  end if;

  return exists (
    select 1
    from public.profiles p
    join auth.users u on u.id = p.id
    where regexp_replace(coalesce(p.phone, ''), '\D', '', 'g')
            = regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')
       or regexp_replace(coalesce(u.email, ''), '\D', '', 'g')
            like regexp_replace(coalesce(p_phone, ''), '\D', '', 'g') || '%'
  );
end;
$$;

revoke all on function public.is_phone_taken(text) from public;
grant execute on function public.is_phone_taken(text) to anon, authenticated, service_role;

-- ---------------------------------------------------------------------
-- H2 — INSERT trips : chauffeur approuvé uniquement
-- H1 — plus d'UPDATE/DELETE client chauffeur (RPC / admin)
-- ---------------------------------------------------------------------
drop policy if exists "trips: driver insert own" on public.trips;
create policy "trips: driver insert own"
  on public.trips for insert
  with check (
    driver_id = (select auth.uid())
    and (
      (select public.current_role_safe()) = 'admin'
      or (
        (select public.current_role_safe()) = 'driver'
        and exists (
          select 1 from public.profiles p
          where p.id = auth.uid() and p.driver_status = 'approved'
        )
      )
    )
  );

drop policy if exists "trips: driver update own" on public.trips;
drop policy if exists "trips: admin update" on public.trips;
create policy "trips: admin update"
  on public.trips for update
  using ((select public.current_role_safe()) = 'admin')
  with check ((select public.current_role_safe()) = 'admin');

drop policy if exists "trips: driver delete own" on public.trips;
drop policy if exists "trips: admin delete" on public.trips;
create policy "trips: admin delete"
  on public.trips for delete
  using ((select public.current_role_safe()) = 'admin');

-- Ajustement capacité (remplace le PATCH seats_* côté client)
create or replace function public.driver_adjust_trip_seats(
  p_trip_id uuid,
  p_delta integer
)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_uid uuid := auth.uid();
  v_t public.trips%rowtype;
  v_cap integer;
  v_occupied integer;
  v_next_total integer;
  v_next_avail integer;
begin
  if v_uid is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if p_delta is null or p_delta = 0 then
    return;
  end if;

  select * into v_t from public.trips where id = p_trip_id for update;
  if not found then
    raise exception 'trip_not_found' using errcode = 'P0002';
  end if;
  if v_t.driver_id is distinct from v_uid
     and coalesce(public.current_role_safe()::text, '') <> 'admin' then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  if v_t.status not in ('scheduled', 'in_progress') then
    raise exception 'trip_not_adjustable' using errcode = 'P0001';
  end if;

  select coalesce(v.seats, 60) into v_cap
  from public.vehicles v where v.id = v_t.vehicle_id;
  if v_cap is null or v_cap < 1 then
    v_cap := 60;
  end if;

  v_occupied := greatest(0, v_t.seats_total - v_t.seats_available);
  v_next_total := v_t.seats_total + p_delta;
  if v_next_total < 1 or v_next_total < v_occupied or v_next_total > v_cap then
    raise exception 'invalid_capacity' using errcode = 'P0001';
  end if;
  v_next_avail := v_next_total - v_occupied;

  update public.trips
     set seats_total = v_next_total,
         seats_available = v_next_avail
   where id = p_trip_id;
end;
$$;

revoke all on function public.driver_adjust_trip_seats(uuid, integer) from public, anon;
grant execute on function public.driver_adjust_trip_seats(uuid, integer) to authenticated;

-- ---------------------------------------------------------------------
-- M2 — Hold des places dès pending (+ confirm ne re-décrémente pas)
-- ---------------------------------------------------------------------
create or replace function public.adjust_trip_seats()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  old_hold boolean;
  new_hold boolean;
begin
  if TG_OP = 'INSERT' then
    if new.status in ('pending', 'confirmed') then
      update public.trips
         set seats_available = greatest(0, seats_available - new.seats)
       where id = new.trip_id;
    end if;
    return new;
  end if;

  if TG_OP = 'DELETE' then
    if old.status in ('pending', 'confirmed') then
      update public.trips
         set seats_available = seats_available + old.seats
       where id = old.trip_id;
    end if;
    return old;
  end if;

  -- UPDATE
  old_hold := old.status in ('pending', 'confirmed');
  new_hold := new.status in ('pending', 'confirmed');

  if old.trip_id is distinct from new.trip_id then
    if old_hold then
      update public.trips set seats_available = seats_available + old.seats
       where id = old.trip_id;
    end if;
    if new_hold then
      update public.trips
         set seats_available = greatest(0, seats_available - new.seats)
       where id = new.trip_id;
    end if;
    return new;
  end if;

  if old_hold and not new_hold then
    update public.trips set seats_available = seats_available + old.seats
     where id = new.trip_id;
  elsif not old_hold and new_hold then
    update public.trips
       set seats_available = greatest(0, seats_available - new.seats)
     where id = new.trip_id;
  elsif old_hold and new_hold and old.seats is distinct from new.seats then
    update public.trips
       set seats_available = greatest(0, seats_available + (old.seats - new.seats))
     where id = new.trip_id;
  end if;
  return new;
end;
$$;

drop trigger if exists bookings_adjust_seats on public.bookings;
create trigger bookings_adjust_seats
  after insert or update or delete on public.bookings
  for each row execute function public.adjust_trip_seats();

-- Confirm : places déjà holdées en pending → ne pas exiger seats_available >= seats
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
    -- Hold déjà fait à l'INSERT pending : pas de 2e contrôle seats_available
  elsif p_status in ('rejected', 'cancelled') then
    if v_b.status not in ('pending', 'confirmed') then
      raise exception 'invalid_transition' using errcode = 'P0001';
    end if;
  end if;

  update public.bookings set status = p_status where id = p_booking_id;
end;
$$;

revoke all on function public.driver_set_booking_status(uuid, public.booking_status)
  from public, anon;
grant execute on function public.driver_set_booking_status(uuid, public.booking_status)
  to authenticated;

-- ---------------------------------------------------------------------
-- M4 — driver_positions lié au trajet du chauffeur
-- ---------------------------------------------------------------------
drop policy if exists "positions: driver insert own" on public.driver_positions;
create policy "positions: driver insert own"
  on public.driver_positions for insert
  with check (
    driver_id = (select auth.uid())
    and exists (
      select 1 from public.trips t
      where t.id = trip_id
        and t.driver_id = auth.uid()
        and t.status = 'in_progress'
    )
  );

drop policy if exists "positions: stakeholders read" on public.driver_positions;
create policy "positions: stakeholders read"
  on public.driver_positions for select
  using (
    driver_id = (select auth.uid())
    or exists (
      select 1 from public.bookings b
      join public.trips t on t.id = b.trip_id
      where b.trip_id = driver_positions.trip_id
        and b.passenger_id = auth.uid()
        and b.status in ('confirmed', 'completed')
        and t.status = 'in_progress'
    )
    or (select public.current_role_safe()) = 'admin'
  );

-- ---------------------------------------------------------------------
-- M5 — plus de lecture publique globale des véhicules (plaques)
--      trips_public jointure conserve l'affichage sur les trajets
-- ---------------------------------------------------------------------
drop policy if exists "vehicles: public read" on public.vehicles;

-- ---------------------------------------------------------------------
-- clear_must_change_password — après updateUser (0062 bloque le PATCH direct)
-- ---------------------------------------------------------------------
create or replace function public.clear_must_change_password()
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'not_allowed' using errcode = '42501';
  end if;
  update public.profiles
     set must_change_password = false
   where id = auth.uid();
end;
$$;

revoke all on function public.clear_must_change_password() from public, anon;
grant execute on function public.clear_must_change_password() to authenticated;

-- WITH CHECK explicite push / device_tokens (hygiène)
drop policy if exists "push: update own" on public.push_subscriptions;
create policy "push: update own"
  on public.push_subscriptions for update
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

drop policy if exists "fcm: update own" on public.device_tokens;
create policy "fcm: update own"
  on public.device_tokens for update
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
