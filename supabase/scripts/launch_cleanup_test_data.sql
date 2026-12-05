-- =====================================================================
-- Nettoyage avant lancement Google Play — Easy Dunya
-- Supprime TOUTES les données de test :
--   passagers, chauffeurs, voyages, réservations, paiements, notes,
--   notifications, positions, véhicules, agences et comptes d'agence,
--   jetons push, compteurs anti-abus.
-- Conserve : comptes ADMIN (profiles.role = 'admin'), villes, prix des
--   villes, configuration de l'application.
--
-- Projet : prfmqfnaqtmyfyxqjeli — Supabase → SQL Editor
-- 1) Exécuter d'abord la partie « Aperçu » seule et vérifier les chiffres.
-- 2) Exécuter ensuite la partie « Purge » (tout ou rien : en cas d'erreur,
--    rien n'est supprimé).
-- Action irréversible : faire une sauvegarde avant (Database → Backups).
--
-- Garde-fou : la purge refuse de tourner si app_config ne pointe pas vers
-- ce projet (évite une exécution accidentelle sur un autre environnement).
-- =====================================================================

-- ---------------------------------------------------------------------
-- Aperçu
-- ---------------------------------------------------------------------
select 'identité projet' as info,
  coalesce(
    (select value from public.app_config where key = 'edge_send_fcm_url' limit 1),
    (select value from public.app_config where key = 'edge_send_push_url' limit 1),
    '(aucune URL edge_* dans app_config)'
  ) as url_attendue_prfmqfnaqtmyfyxqjeli;

select 'comptes à conserver (admin)' as info, u.email, p.full_name, p.phone
from auth.users u
join public.profiles p on p.id = u.id
where p.role = 'admin';

select 'comptes supprimés' as info, count(*) as nb
from auth.users u
where not exists (select 1 from public.profiles p where p.id = u.id and p.role = 'admin');

select 'profils par rôle' as info, role::text, count(*) from public.profiles group by role
union all select 'voyages', null, count(*) from public.trips
union all select 'réservations', null, count(*) from public.bookings
union all select 'agences', null, count(*) from public.agencies;

-- ---------------------------------------------------------------------
-- Purge
-- ---------------------------------------------------------------------
do $$
declare
  admins int;
  t text;
  project_ok boolean;
begin
  -- Identité du projet : au moins une URL edge doit contenir le ref prod.
  select exists (
    select 1 from public.app_config
    where key in ('edge_send_fcm_url', 'edge_send_push_url')
      and value like '%prfmqfnaqtmyfyxqjeli%'
  ) into project_ok;
  if not project_ok then
    raise exception
      'Mauvais projet : purge annulée (attendu prfmqfnaqtmyfyxqjeli dans app_config.edge_*_url).';
  end if;

  select count(*) into admins
  from public.profiles p
  join auth.users u on u.id = p.id
  where p.role = 'admin';
  if admins = 0 then
    raise exception 'Aucun compte admin trouvé : purge annulée.';
  end if;

  -- Tables de données de test (ordre : dépendances d'abord). Les tables
  -- absentes sur ce projet sont ignorées.
  foreach t in array array[
    'payments', 'ratings', 'notifications', 'driver_positions',
    'agency_bookings', 'agency_trips', 'agency_drivers', 'agency_vehicles',
    'agency_points', 'agency_staff', 'agencies', 'agency_kv',
    'bookings', 'rate_limit_hits'
  ] loop
    if to_regclass('public.' || t) is not null then
      execute format('delete from public.%I', t);
    end if;
  end loop;

  update public.profiles set current_trip_id = null where current_trip_id is not null;
  delete from public.trips;
  delete from public.vehicles;

  foreach t in array array['push_subscriptions', 'device_tokens'] loop
    if to_regclass('public.' || t) is not null then
      execute format(
        'delete from public.%I x where not exists (select 1 from public.profiles p where p.id = x.user_id and p.role = ''admin'')',
        t);
    end if;
  end loop;

  -- Comptes : tout sauf les admins (passagers, chauffeurs, employés d'agence,
  -- comptes sans profil).
  delete from auth.users u
  where not exists (select 1 from public.profiles p where p.id = u.id and p.role = 'admin');

  raise notice 'Purge terminée. % compte(s) admin conservé(s).', admins;
end;
$$;

-- ---------------------------------------------------------------------
-- Vérification
-- ---------------------------------------------------------------------
select 'profils par rôle' as info, role::text, count(*) from public.profiles group by role
union all select 'comptes auth', null, count(*) from auth.users
union all select 'voyages', null, count(*) from public.trips
union all select 'réservations', null, count(*) from public.bookings
union all select 'agences', null, count(*) from public.agencies
union all select 'villes (conservées)', null, count(*) from public.cities;
