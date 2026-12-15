#!/usr/bin/env bash
# Instantané en lecture seule de la production (site Netlify + Supabase),
# vu comme un visiteur anonyme. Écrit un rapport Markdown sur stdout.
#
#   bash scripts/prod-snapshot.sh > docs/production-snapshot.md
#
# Les fonctions SQL sont appelées en GET : PostgREST les exécute dans une
# transaction en lecture seule, donc aucune écriture n'est possible.
#   25006 / 200 -> la fonction s'exécute pour anon
#   42501       -> EXECUTE refusé à anon
#   PGRST202    -> fonction absente (migration non appliquée)
set -euo pipefail

SITE="${SITE:-https://easydunya.netlify.app}"
SUPA="${SUPA:-https://prfmqfnaqtmyfyxqjeli.supabase.co}"
ZERO="00000000-0000-0000-0000-000000000000"
TMP="$(mktemp -d)"
trap 'rm -rf "$TMP"' EXIT

curl -fsS "$SITE/" -o "$TMP/index.html"
BUNDLE="$(grep -oE 'assets/index-[A-Za-z0-9_-]+\.js' "$TMP/index.html" | head -1)"
curl -fsS "$SITE/$BUNDLE" -o "$TMP/bundle.js"
KEY="${SUPABASE_ANON_KEY:-$(grep -oE 'eyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+' "$TMP/bundle.js" | head -1)}"

has() { grep -q -- "$1" "$TMP/bundle.js" && echo oui || echo non; }

rpc() {
  local fn="$1" qs="${2:-}" out code
  out="$(curl -sS "$SUPA/rest/v1/rpc/$fn${qs:+?$qs}" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" -w $'\n%{http_code}')"
  code="${out##*$'\n'}"
  local pg
  pg="$(printf '%s' "${out%$'\n'*}" | python3 -c 'import json,sys
try: print(json.load(sys.stdin).get("code") or "")
except Exception: print("")' 2>/dev/null || true)"
  case "$pg" in
    25006) echo "exécutée (anon)" ;;
    42501) echo "refusée à anon" ;;
    PGRST202) echo "absente" ;;
    PT429) echo "limitée (429)" ;;
    "") [ "$code" = 200 ] && echo "exécutée (anon)" || echo "HTTP $code" ;;
    *) echo "erreur $pg (HTTP $code)" ;;
  esac
}

table() {
  local out code
  out="$(curl -sS "$SUPA/rest/v1/$1?select=*&limit=1" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" -w $'\n%{http_code}')"
  code="${out##*$'\n'}"
  if [ "$code" = 200 ]; then
    [ "${out%$'\n'*}" = "[]" ] && echo "0 ligne visible" || echo "LIGNES VISIBLES"
  else
    echo "HTTP $code"
  fi
}

fn_status() {
  local a b
  a="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$SUPA/functions/v1/$1" -H 'Content-Type: application/json' -d '{}')"
  b="$(curl -s -o /dev/null -w '%{http_code}' -X POST "$SUPA/functions/v1/$1" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" -H 'Content-Type: application/json' -d '{}')"
  echo "$a | $b"
}

AUTH="$(curl -fsS "$SUPA/auth/v1/settings" -H "apikey: $KEY")"
auth() { printf '%s' "$AUTH" | python3 -c "import json,sys;d=json.load(sys.stdin);print(eval(sys.argv[1]))" "$1"; }

cat <<EOF
# Instantané de la production

Relevé le $(date -u '+%Y-%m-%d %H:%M') UTC avec \`scripts/prod-snapshot.sh\`, en anonyme et en lecture seule.

## Site ($SITE)

| Élément | Valeur |
|---|---|
| Bundle principal | \`$BUNDLE\` ($(wc -c <"$TMP/bundle.js") octets) |
| Mot de passe démo \`demo1234\` présent | $(has demo1234) |
| Appel \`notify_user\` (ancien) | $(has notify_user) |
| Appel \`notify_me\` (PR #31) | $(has notify_me) |
| Session agence \`ed-agency-auth\` (PR #29) | $(has ed-agency-auth) |
| RPC \`agency_sell_seats\` (PR #29) | $(has agency_sell_seats) |

## Supabase Auth

| Réglage | Valeur |
|---|---|
| Inscriptions désactivées (\`disable_signup\`) | $(auth 'd["disable_signup"]') |
| Connexion e-mail / téléphone | $(auth 'd["external"]["email"]') / $(auth 'd["external"]["phone"]') |
| Confirmation automatique e-mail / téléphone | $(auth 'd["mailer_autoconfirm"]') / $(auth 'd["phone_autoconfirm"]') |
| Fournisseur SMS | $(auth 'd.get("sms_provider")') |

## Fonctions SQL (appel anonyme)

| Fonction | Migration repère | Résultat | Attendu après déploiement complet |
|---|---|---|---|
| \`request_ip\` | 0055 | $(rpc request_ip) | présente |
| \`my_agency_id\` | 0057 | $(rpc my_agency_id) | exécutée (anon) |
| \`agency_public_seats\` | 0057 | $(rpc agency_public_seats) | exécutée (anon) |
| \`get_agency_booking_by_code\` | 0057 | $(rpc get_agency_booking_by_code "p_code=INVALID") | exécutée (anon) |
| \`notify_me\` | 0058 | $(rpc notify_me "p_title=x") | refusée à anon |
| \`notify_user\` | 0058 | $(rpc notify_user "p_user=$ZERO&p_title=x") | refusée à anon |
| \`broadcast_drivers_same_destination\` | 0058 | $(rpc broadcast_drivers_same_destination "p_to_city=$ZERO&p_date=2000-01-01&p_title=x&p_body=x") | refusée à anon |
| \`expire_overdue_trips\` | 0058 | $(rpc expire_overdue_trips) | refusée à anon |
| \`get_booking_by_code\` | 0058 | $(rpc get_booking_by_code "p_code=INVALID") | exécutée (anon) |

La politique \`profiles: read own\` (0059) n'est pas vérifiable en anonyme.

## Tables (lecture anonyme)

| Table | Résultat |
|---|---|
EOF
for t in profiles bookings trips notifications push_subscriptions agency_kv agencies agency_staff agency_bookings app_config; do
  echo "| \`$t\` | $(table "$t") |"
done

cat <<EOF

## Edge Functions (POST \`{}\`)

Colonnes : sans jeton, puis avec la clé anon. 401 sans jeton = \`verify_jwt\` actif ; 404 = non déployée.

| Fonction | Sans jeton | Clé anon |
|---|---|---|
EOF
for f in $(ls "$(dirname "$0")/../supabase/functions" | grep -v '^_'); do
  echo "| \`$f\` | $(fn_status "$f") |"
done

# Mot de passe valide + utilisateur inexistant : la version protégée répond
# 401 « Session invalide » avant toute modification.
RESET="$(curl -s -X POST "$SUPA/functions/v1/reset-user-password" -H "apikey: $KEY" -H "Authorization: Bearer $KEY" \
  -H 'Content-Type: application/json' -d "{\"userId\":\"$ZERO\",\"newPassword\":\"probe-abcdefgh\"}" -w ' (HTTP %{http_code})')"
cat <<EOF

\`reset-user-password\` avec la clé anon et un mot de passe valide : \`$RESET\` (attendu : 401 « Session invalide »).
EOF
