-- =====================================================================
-- 0056_agency_kv_lockdown.sql
-- Rattrapage pour toute base où l'ancienne 0048 aurait été appliquée :
-- supprime les policies publiques de agency_kv, retire les droits et
-- efface le document (il contient les mots de passe agence en clair).
-- Sans effet si la table n'existe pas.
-- =====================================================================

do $$
begin
  if to_regclass('public.agency_kv') is null then
    return;
  end if;

  execute 'drop policy if exists "agency_kv: public read" on public.agency_kv';
  execute 'drop policy if exists "agency_kv: public insert" on public.agency_kv';
  execute 'drop policy if exists "agency_kv: public update" on public.agency_kv';
  execute 'alter table public.agency_kv enable row level security';
  execute 'revoke all on public.agency_kv from public, anon, authenticated';
  execute 'delete from public.agency_kv';
end;
$$;
