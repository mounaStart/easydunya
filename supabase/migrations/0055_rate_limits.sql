-- =====================================================================
-- 0055_rate_limits.sql
-- Limitation des tentatives (pentest 5 déc. 2026) :
--   • is_phone_taken      : 20 / heure / adresse IP (énumération des numéros)
--   • inscription passager: 10 / heure / IP (fonction register-passenger)
--   • réservation invité  : 5 / heure / IP et 5 / jour / numéro invité
--   • réservation connecté: 10 / heure / compte
-- Les appels service_role (fonctions Edge) et admin ne sont pas limités.
-- Les limites sont larges : en Mauritanie beaucoup d'abonnés mobiles
-- partagent la même adresse IP (NAT opérateur).
-- Dépassement : erreur SQLSTATE PT429 → PostgREST répond HTTP 429.
-- =====================================================================

create table if not exists public.rate_limit_hits (
  id         bigint generated always as identity primary key,
  bucket     text not null,
  key        text not null,
  created_at timestamptz not null default now()
);

create index if not exists rate_limit_hits_lookup_idx
  on public.rate_limit_hits (bucket, key, created_at desc);

alter table public.rate_limit_hits enable row level security;
revoke all on public.rate_limit_hits from public, anon, authenticated;

-- IP du client telle que transmise par la passerelle Supabase.
-- cf-connecting-ip est posé par Cloudflare et ne peut pas être forgé par le
-- client, contrairement au premier élément de x-forwarded-for.
create or replace function public.request_ip()
returns text
language plpgsql
stable
set search_path = public
as $$
declare
  h json;
begin
  begin
    h := nullif(current_setting('request.headers', true), '')::json;
  exception when others then
    return null;
  end;
  if h is null then
    return null;
  end if;
  return nullif(trim(coalesce(
    h ->> 'cf-connecting-ip',
    h ->> 'x-real-ip',
    split_part(h ->> 'x-forwarded-for', ',', 1)
  )), '');
end;
$$;

revoke all on function public.request_ip() from public, anon, authenticated;

-- current_user ne convient pas : dans une fonction security definer il vaut
-- toujours le propriétaire. On lit le rôle du JWT de la requête PostgREST.
create or replace function public.rate_limit_exempt()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(
           nullif(current_setting('request.jwt.claims', true), '')::json ->> 'role',
           ''
         ) = 'service_role'
      or coalesce(public.current_role_safe()::text, '') = 'admin';
$$;

revoke all on function public.rate_limit_exempt() from public, anon, authenticated;

-- Enregistre un essai et lève PT429 si la limite est atteinte. Un essai
-- refusé n'est pas compté (la transaction est annulée par l'erreur).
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

-- ---------------------------------------------------------------------
-- is_phone_taken : même logique qu'en 0021, avec limite par IP.
-- ---------------------------------------------------------------------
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
      'is_phone_taken', public.request_ip(), 20, 3600,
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
-- Inscription passager (appelée par la fonction Edge register-passenger
-- avec l'IP du client, en service_role).
-- ---------------------------------------------------------------------
create or replace function public.check_signup_rate_limit(p_ip text)
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  perform public.enforce_rate_limit(
    'signup', p_ip, 10, 3600,
    'Trop d''inscriptions depuis cette connexion. Réessayez dans une heure.'
  );
end;
$$;

revoke all on function public.check_signup_rate_limit(text) from public, anon, authenticated;
grant execute on function public.check_signup_rate_limit(text) to service_role;

-- ---------------------------------------------------------------------
-- Réservations
-- ---------------------------------------------------------------------
create or replace function public.tg_bookings_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  ip text;
begin
  if public.rate_limit_exempt() then
    return new;
  end if;

  if new.passenger_id is null then
    ip := public.request_ip();
    perform public.enforce_rate_limit(
      'booking_guest_ip', ip, 5, 3600,
      'Trop de réservations depuis cette connexion. Réessayez dans une heure ou connectez-vous.'
    );
    perform public.enforce_rate_limit(
      'booking_guest_phone',
      regexp_replace(coalesce(new.guest_phone, ''), '\D', '', 'g'),
      5, 86400,
      'Trop de réservations pour ce numéro aujourd''hui.'
    );
  else
    perform public.enforce_rate_limit(
      'booking_user', new.passenger_id::text, 10, 3600,
      'Trop de réservations en peu de temps. Réessayez dans une heure.'
    );
  end if;

  return new;
end;
$$;

drop trigger if exists trg_bookings_rate_limit on public.bookings;
create trigger trg_bookings_rate_limit
  before insert on public.bookings
  for each row execute function public.tg_bookings_rate_limit();
