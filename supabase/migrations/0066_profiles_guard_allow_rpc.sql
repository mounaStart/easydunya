-- =====================================================================
-- 0066 — Débloque les RPC légitimes refusées par le trigger profiles
--
-- Depuis 0062, le trigger refuse toute modification de must_change_password
-- et current_trip_id par un non-admin, y compris depuis nos propres RPC :
--   • clear_must_change_password → chauffeur bloqué sur « Changer le mot de
--     passe » alors que le mot de passe est déjà changé
--   • driver_start_trip / driver_end_trip / cancel_trip_with_broadcast
--     → « Modification du trajet en cours interdite. »
--
-- Le trigger passe en SECURITY INVOKER pour que current_user soit fiable :
--   anon / authenticated → écriture directe via l'API : toujours refusée
--   propriétaire         → RPC SECURITY DEFINER, qui fait ses propres contrôles
-- role, driver_status, notes, CGU et INSERT restent verrouillés comme avant,
-- y compris depuis une RPC.
-- Pré-requis : 0064, 0065. Idempotente.
-- =====================================================================

create or replace function public.tg_profiles_guard_privileged_fields()
returns trigger
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_jwt_role text;
  v_claims text;
  v_is_super boolean;
  v_allow_terms boolean;
  v_direct boolean := current_user in ('anon', 'authenticated');
begin
  v_claims := nullif(current_setting('request.jwt.claims', true), '');
  v_jwt_role := coalesce(
    nullif(current_setting('request.jwt.claim.role', true), ''),
    case when v_claims is not null then (v_claims::json ->> 'role') end,
    ''
  );
  v_allow_terms := coalesce(current_setting('app.allow_terms_update', true), '') = '1';

  if v_jwt_role = 'service_role' then
    return new;
  end if;

  select coalesce(r.rolsuper, false) into v_is_super
  from pg_roles r where r.rolname = session_user;
  if coalesce(v_is_super, false)
     and v_claims is null
     and nullif(current_setting('request.jwt.claim.sub', true), '') is null then
    return new;
  end if;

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
    if v_direct and new.current_trip_id is distinct from old.current_trip_id then
      raise exception 'Modification du trajet en cours interdite.' using errcode = '42501';
    end if;
    if v_direct and new.must_change_password is distinct from old.must_change_password then
      raise exception 'Modification du drapeau mot de passe interdite.' using errcode = '42501';
    end if;
    if not v_allow_terms and (
         new.terms_accepted_version is distinct from old.terms_accepted_version
      or new.terms_accepted_at is distinct from old.terms_accepted_at
    ) then
      raise exception 'Utilisez accept_terms pour enregistrer les CGU.'
        using errcode = '42501';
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
