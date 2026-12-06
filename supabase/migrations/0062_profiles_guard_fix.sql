-- =====================================================================
-- 0062 — Corrige le bypass d'escalade de rôle dans tg_profiles_guard
--
-- Bug (pentest) : la fonction est SECURITY DEFINER. Le test
--   current_user in ('postgres', 'supabase_admin')
-- est alors TOUJOURS vrai (current_user = propriétaire de la fonction),
-- donc n'importe quel passager pouvait :
--   update profiles set role = 'admin'
--
-- Correctif :
--   • bypass uniquement si JWT service_role, ou session superuser SANS JWT
--     (SQL Editor / migrations : on lit session_user, pas current_user)
--   • figer aussi rating_avg, rating_count, current_trip_id,
--     must_change_password (sauf admin / service_role / SQL Editor)
--   • WITH CHECK explicite sur profiles: update own
-- Pré-requis : 0026. Idempotente.
-- =====================================================================

create or replace function public.tg_profiles_guard_privileged_fields()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_jwt_role text;
  v_claims text;
  v_is_super boolean;
begin
  v_claims := nullif(current_setting('request.jwt.claims', true), '');
  v_jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    case when v_claims is not null then (v_claims::json ->> 'role') end,
    ''
  );

  -- Edge Functions (service_role)
  if v_jwt_role = 'service_role' then
    return new;
  end if;

  -- SQL Editor / migrations : superuser et aucun JWT PostgREST
  select coalesce(r.rolsuper, false) into v_is_super
  from pg_roles r where r.rolname = session_user;
  if coalesce(v_is_super, false)
     and v_claims is null
     and nullif(current_setting('request.jwt.claim.sub', true), '') is null then
    return new;
  end if;

  -- Admin plateforme connecté
  if coalesce(public.current_role_safe()::text, '') = 'admin' then
    return new;
  end if;

  if tg_op = 'UPDATE' then
    if new.role is distinct from old.role then
      raise exception 'Modification du rôle interdite.' using errcode = '42501';
    end if;
    if new.driver_status is distinct from old.driver_status then
      raise exception 'Modification du statut chauffeur interdite.' using errcode = '42501';
    end if;
    if new.rating_avg is distinct from old.rating_avg
       or new.rating_count is distinct from old.rating_count then
      raise exception 'Modification de la note interdite.' using errcode = '42501';
    end if;
    if new.current_trip_id is distinct from old.current_trip_id then
      raise exception 'Modification du trajet en cours interdite.' using errcode = '42501';
    end if;
    if new.must_change_password is distinct from old.must_change_password then
      raise exception 'Modification du drapeau mot de passe interdite.' using errcode = '42501';
    end if;
  end if;

  if tg_op = 'INSERT' then
    if new.role is distinct from 'passenger'::public.user_role then
      raise exception 'Création de profil avec un rôle privilégié interdite.'
        using errcode = '42501';
    end if;
  end if;

  return new;
end;
$$;

drop trigger if exists trg_profiles_guard_privileged_fields on public.profiles;
create trigger trg_profiles_guard_privileged_fields
  before insert or update on public.profiles
  for each row
  execute function public.tg_profiles_guard_privileged_fields();

-- Policy : WITH CHECK explicite (id stable). role / notes / lock → trigger.
drop policy if exists "profiles: update own" on public.profiles;
create policy "profiles: update own"
  on public.profiles for update
  using ((select auth.uid()) = id)
  with check ((select auth.uid()) = id);
