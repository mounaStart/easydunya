-- =====================================================================
-- 0059_profiles_driver_privacy.sql
-- Pentest du 5 décembre 2026 : tout utilisateur connecté (il suffit de
-- créer un compte passager) lisait le profil complet de tous les
-- chauffeurs, téléphone compris.
-- Les noms, photos et notes publics passent par la vue trips_public ;
-- le téléphone par get_driver_phone_by_code (réservation active).
-- À appliquer APRÈS le déploiement du site de la PR #26 (la page
-- Réservation de l'ancien site lit encore le téléphone directement).
-- =====================================================================
drop policy if exists "profiles: read own" on public.profiles;
create policy "profiles: read own"
  on public.profiles for select
  using (
    (select auth.uid()) = id
    or (select public.current_role_safe()) = 'admin'
  );
