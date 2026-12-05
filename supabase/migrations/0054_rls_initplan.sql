-- =====================================================================
-- 0054_rls_initplan.sql
-- Alerte Supabase « Auth RLS Initialization Plan » (performance) :
-- auth.uid() / auth.role() / auth.jwt() dans une policy sont réévalués à
-- chaque ligne. Les entourer de (select …) les évalue une seule fois par
-- requête. Même résultat d'accès, seules les policies public.* sont réécrites.
-- Rejouable : les appels déjà entourés ne sont pas modifiés.
-- =====================================================================

do $$
declare
  r record;
  pattern constant text := '(?<!SELECT )auth\.(uid|role|jwt)\(\)';
  new_qual text;
  new_check text;
  stmt text;
begin
  for r in
    select schemaname, tablename, policyname, qual, with_check
    from pg_policies
    where schemaname = 'public'
      and (coalesce(qual, '') || ' ' || coalesce(with_check, '')) ~ pattern
  loop
    new_qual  := regexp_replace(r.qual, pattern, '(select auth.\1())', 'g');
    new_check := regexp_replace(r.with_check, pattern, '(select auth.\1())', 'g');
    stmt := format('alter policy %I on %I.%I', r.policyname, r.schemaname, r.tablename);
    if new_qual is not null then
      stmt := stmt || format(' using (%s)', new_qual);
    end if;
    if new_check is not null then
      stmt := stmt || format(' with check (%s)', new_check);
    end if;
    execute stmt;
  end loop;
end;
$$;
