# Instantané de la production

Relevé le 2026-12-05 13:28 UTC avec `scripts/prod-snapshot.sh`, en anonyme et en lecture seule.

## Site (https://easydunya.netlify.app)

| Élément | Valeur |
|---|---|
| Bundle principal | `assets/index-sEC8dYuT.js` (1052807 octets) |
| Mot de passe démo `demo1234` présent | non |
| Appel `notify_user` (ancien) | non |
| Appel `notify_me` (PR #31) | oui |
| Session agence `ed-agency-auth` (PR #29) | oui |
| RPC `agency_sell_seats` (PR #29) | oui |

## Supabase Auth

| Réglage | Valeur |
|---|---|
| Inscriptions désactivées (`disable_signup`) | True |
| Connexion e-mail / téléphone | True / True |
| Confirmation automatique e-mail / téléphone | False / False |
| Fournisseur SMS | twilio |

## Fonctions SQL (appel anonyme)

| Fonction | Migration repère | Résultat | Attendu après déploiement complet |
|---|---|---|---|
| `request_ip` | 0055 | refusée à anon | présente |
| `my_agency_id` | 0057 | exécutée (anon) | exécutée (anon) |
| `agency_public_seats` | 0057 | exécutée (anon) | exécutée (anon) |
| `get_agency_booking_by_code` | 0057 | exécutée (anon) | exécutée (anon) |
| `notify_me` | 0058 | refusée à anon | refusée à anon |
| `notify_user` | 0058 | refusée à anon | refusée à anon |
| `broadcast_drivers_same_destination` | 0058 | refusée à anon | refusée à anon |
| `expire_overdue_trips` | 0058 | refusée à anon | refusée à anon |
| `get_booking_by_code` | 0058 | exécutée (anon) | exécutée (anon) |

La politique `profiles: read own` (0059) n'est pas vérifiable en anonyme.

## Tables (lecture anonyme)

| Table | Résultat |
|---|---|
| `profiles` | HTTP 401 |
| `bookings` | 0 ligne visible |
| `trips` | LIGNES VISIBLES |
| `notifications` | 0 ligne visible |
| `push_subscriptions` | 0 ligne visible |
| `agency_kv` | HTTP 404 |
| `agencies` | 0 ligne visible |
| `agency_staff` | HTTP 401 |
| `agency_bookings` | HTTP 401 |
| `app_config` | HTTP 401 |

## Edge Functions (POST `{}`)

Colonnes : sans jeton, puis avec la clé anon. 401 sans jeton = `verify_jwt` actif ; 404 = non déployée.

| Fonction | Sans jeton | Clé anon |
|---|---|---|
| `admin-book-passenger` | 401 | 401 |
| `admin-create-agency` | 401 | 401 |
| `agency-staff` | 401 | 403 |
| `create-driver-account` | 401 | 401 |
| `delete-own-account` | 401 | 401 |
| `directions` | 401 | 400 |
| `register-passenger` | 400 | 400 |
| `reset-user-password` | 401 | 400 |
| `send-fcm` | 401 | 403 |
| `send-push` | 401 | 500 |

`reset-user-password` avec la clé anon et un mot de passe valide : `{"error":"Session invalide."} (HTTP 401)` (attendu : 401 « Session invalide »).
