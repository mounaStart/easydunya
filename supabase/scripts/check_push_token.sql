-- Vérifie que le jeton utilisé par le trigger de notifications pour appeler
-- send-fcm est bien la clé service_role (obligatoire depuis le correctif
-- pentest : send-fcm refuse désormais tout autre appelant).
-- Supabase → SQL Editor → Run. Résultat attendu : role = service_role.
select key,
       convert_from(
         decode(
           rpad(translate(split_part(value, '.', 2), '-_', '+/'),
                ((length(split_part(value, '.', 2)) + 3) / 4) * 4, '='),
           'base64'),
         'utf8')::json ->> 'role' as role
from public.app_config
where key = 'edge_send_fcm_token';

-- Si role = anon : remplacer par la clé service_role
-- (Project Settings → API Keys → Legacy API keys → service_role) :
-- update public.app_config set value = '<SERVICE_ROLE_KEY>' where key = 'edge_send_fcm_token';
