-- =====================================================================
-- 0053_password_reset_sms.sql
-- Codes SMS de réinitialisation du mot de passe (« Mot de passe oublié »).
-- Table lue/écrite uniquement par la fonction Edge password-reset-sms
-- (service_role) : aucune policy, aucun droit pour anon/authenticated.
-- Une ligne est aussi créée pour un numéro inconnu (user_id null, aucun SMS)
-- afin que les limites d'envoi ne révèlent pas si un compte existe.
-- =====================================================================

create table if not exists public.password_reset_codes (
  id          uuid primary key default gen_random_uuid(),
  user_id     uuid references auth.users(id) on delete cascade,
  phone       text not null,
  code_hash   text,
  request_ip  text,
  attempts    integer not null default 0,
  expires_at  timestamptz not null,
  used_at     timestamptz,
  created_at  timestamptz not null default now()
);

create index if not exists password_reset_codes_phone_idx
  on public.password_reset_codes (phone, created_at desc);
create index if not exists password_reset_codes_ip_idx
  on public.password_reset_codes (request_ip, created_at desc);

alter table public.password_reset_codes enable row level security;
revoke all on public.password_reset_codes from public, anon, authenticated;
