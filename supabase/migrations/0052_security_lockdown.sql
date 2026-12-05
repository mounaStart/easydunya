-- =====================================================================
-- 0052_security_lockdown.sql
-- Fuite constatée le 5 déc. 2026 : users_admin, drivers_admin et
-- admin_dashboard_stats étaient lisibles sans connexion (les vues
-- s'exécutent avec les droits de leur propriétaire, donc sans RLS).
--   • Plus aucun accès direct aux trois vues (anon ET authenticated :
--     tout le monde peut créer un compte passager).
--   • Lecture admin via des fonctions qui vérifient le rôle.
--   • profiles n'est plus lisible sans connexion (téléphones chauffeurs).
--   • Téléphone du chauffeur pour un invité : uniquement avec son code.
-- =====================================================================

revoke all on public.users_admin           from public, anon, authenticated;
revoke all on public.drivers_admin         from public, anon, authenticated;
revoke all on public.admin_dashboard_stats from public, anon, authenticated;

revoke select on public.profiles from anon;

create or replace function public.admin_list_users()
returns setof public.users_admin
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.current_role_safe() is distinct from 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query select * from public.users_admin;
end;
$$;

revoke all on function public.admin_list_users() from public, anon;
grant execute on function public.admin_list_users() to authenticated;

create or replace function public.admin_list_drivers()
returns setof public.drivers_admin
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if public.current_role_safe() is distinct from 'admin' then
    raise exception 'forbidden' using errcode = '42501';
  end if;
  return query select * from public.drivers_admin;
end;
$$;

revoke all on function public.admin_list_drivers() from public, anon;
grant execute on function public.admin_list_drivers() to authenticated;

-- Réservation encore active uniquement : le code ne doit pas donner le
-- numéro du chauffeur indéfiniment.
create or replace function public.get_driver_phone_by_code(p_code text)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select p.phone
  from public.bookings b
  join public.trips t on t.id = b.trip_id
  join public.profiles p on p.id = t.driver_id
  where b.confirmation_code = upper(trim(p_code))
    and b.status in ('pending', 'confirmed')
    and t.status in ('scheduled', 'in_progress')
  limit 1;
$$;

revoke all on function public.get_driver_phone_by_code(text) from public;
grant execute on function public.get_driver_phone_by_code(text) to anon, authenticated;
