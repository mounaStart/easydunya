-- =====================================================================
-- 0048 — État partagé des agences : DÉSACTIVÉ
-- La version d'origine créait agency_kv avec des policies publiques
-- (lecture/écriture pour tout visiteur, sans connexion) : n'importe qui
-- aurait pu lire les comptes et mots de passe de toutes les agences, ou
-- écraser leurs données. Elle n'a jamais été appliquée en production.
-- La table est créée verrouillée (aucun accès anon/authenticated) ;
-- l'Espace agence reste une démo hors ligne jusqu'à sa refonte avec de
-- vrais comptes Supabase par agence. Voir 0056_agency_kv_lockdown.sql.
-- =====================================================================

create table if not exists public.agency_kv (
  id         text primary key,
  payload    jsonb not null,
  updated_at timestamptz not null default now()
);

alter table public.agency_kv enable row level security;
revoke all on public.agency_kv from public, anon, authenticated;
