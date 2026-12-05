-- =====================================================================
-- 0060 — Téléphone chauffeur réservé au passager + rate limit atomique
--
-- 1. get_driver_phone_by_code : ne renvoie le numéro que si l'appelant
--    est le passager de la réservation ou un admin (même logique que
--    get_booking_by_code pour le téléphone). Sinon null.
-- 2. enforce_rate_limit : verrou consultatif sur (bucket, key) pour
--    empêcher une rafale parallèle de dépasser p_max.
-- Pré-requis : 0055 et 0058. Idempotente.
-- =====================================================================

create or replace function public.get_driver_phone_by_code(p_code text)
returns text
language plpgsql
volatile
security definer
set search_path = public
as $$
declare
  v_code text := upper(trim(coalesce(p_code, '')));
  v_uid uuid := auth.uid();
  v_admin boolean := coalesce(public.current_role_safe()::text, '') = 'admin';
  v_phone text;
  v_passenger uuid;
begin
  if v_code = '' or length(v_code) > 20 then
    return null;
  end if;
  if not v_admin then
    perform public.enforce_rate_limit(
      'driver_phone_lookup', coalesce(v_uid::text, public.request_ip()), 30, 3600,
      'Trop de recherches. Réessayez dans une heure.'
    );
  end if;

  select p.phone, b.passenger_id
    into v_phone, v_passenger
  from public.bookings b
  join public.trips t on t.id = b.trip_id
  join public.profiles p on p.id = t.driver_id
  where b.confirmation_code = v_code
    and b.status in ('pending', 'confirmed')
    and t.status in ('scheduled', 'in_progress')
  limit 1;

  if v_phone is null then
    return null;
  end if;
  if v_admin or (v_uid is not null and v_passenger = v_uid) then
    return v_phone;
  end if;
  -- Tiers / anonyme : masqué (null). Un code sur un billet perdu ne suffit plus.
  return null;
end;
$$;

revoke all on function public.get_driver_phone_by_code(text) from public;
grant execute on function public.get_driver_phone_by_code(text) to anon, authenticated;

-- ---------------------------------------------------------------------
-- Rate limit atomique : sérialise les appels pour une même (bucket, key)
-- dans la transaction courante, pour qu'une rafale parallèle ne dépasse
-- pas p_max.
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
    return;
  end if;

  -- Deux clés 32 bits dérivées de bucket+key : une seule session à la fois
  -- peut compter/insérer pour cette paire.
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
