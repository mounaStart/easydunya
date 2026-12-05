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
-- =====================================================================

-- ---------------------------------------------------------------------
-- Aperçu
-- ---------------------------------------------------------------------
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
begin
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
