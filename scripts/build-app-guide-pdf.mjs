/**
 * Génère le dossier PDF Easy Dunya à partir des captures.
 */
import { chromium } from "playwright";
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const SHOT = process.env.SHOT_DIR || "/tmp/ed-guide-shots";
const OUT_DIR = join(ROOT, "docs");
const ART = "/opt/cursor/artifacts";
const HTML_DIR = "/tmp/ed-guide-html";

mkdirSync(OUT_DIR, { recursive: true });
mkdirSync(ART, { recursive: true });
mkdirSync(join(HTML_DIR, "shots"), { recursive: true });

const used = [
  "01-accueil-desktop",
  "02-recherche-resultats",
  "03-carte-voyages",
  "04-detail-voyage",
  "05-connexion",
  "06-inscription",
  "07-verifier-reservation",
  "08-a-propos",
  "09-confidentialite",
  "12-page-recherche",
  "13-accueil-mobile",
  "14-connexion-mobile",
  "15-accueil-arabe",
  "16-accueil-arabe-desktop",
  "20-agence-tableau",
  "21-agence-departs",
  "22-agence-places",
  "23-agence-reservations",
  "24-agence-guichet",
  "25-agence-embarquement",
  "26-agence-rapports",
  "27-agence-vehicules",
  "28-agence-chauffeurs",
  "29-agence-equipe",
  "30-agence-parametres",
  "32-agence-arabe",
  "33-agence-mobile",
];
for (const name of used) {
  copyFileSync(join(SHOT, `${name}.png`), join(HTML_DIR, "shots", `${name}.png`));
}
copyFileSync(join(ROOT, "public/brand/logo.png"), join(HTML_DIR, "logo.png"));
copyFileSync(join(ROOT, "public/brand/emblem.png"), join(HTML_DIR, "emblem.png"));

function shot(file, caption, variant = "wide") {
  const cls = variant === "phone" ? "phone" : "wide";
  return `
    <figure class="shot ${cls}">
      <img src="shots/${file}.png" alt="${caption}" />
      <figcaption>${caption}</figcaption>
    </figure>`;
}

const html = `<!DOCTYPE html>
<html lang="fr">
<head>
<meta charset="utf-8" />
<title>Easy Dunya — Dossier de présentation</title>
<style>
  @page { size: A4; margin: 14mm 13mm 18mm; }
  @page :first { margin: 0; }
  * { box-sizing: border-box; }
  html, body {
    margin: 0; padding: 0;
    font-family: "Segoe UI", "Inter", system-ui, sans-serif;
    color: #0f172a;
    font-size: 11.2pt;
    line-height: 1.45;
    background: #fff;
  }
  h1 { font-size: 22pt; margin: 0 0 8px; letter-spacing: -0.03em; }
  h2 {
    font-size: 15pt; color: #1565c0; margin: 22px 0 8px;
    border-bottom: 2px solid #f97316; padding-bottom: 4px;
    page-break-after: avoid;
  }
  h3 { font-size: 12.5pt; margin: 16px 0 6px; color: #1e3a5f; page-break-after: avoid; }
  p { margin: 0 0 8px; }
  ul { margin: 4px 0 10px; padding-left: 18px; }
  li { margin: 3px 0; }
  .muted { color: #64748b; }
  .cover {
    page-break-after: always;
    min-height: 297mm;
    padding: 28mm 18mm 18mm;
    background:
      linear-gradient(160deg, #0b3d7a 0%, #1976d2 42%, #f97316 100%);
    color: #fff;
    display: flex; flex-direction: column; justify-content: space-between;
  }
  .cover-brand { display: flex; align-items: center; gap: 16px; }
  .cover-brand img { width: 72px; height: 72px; background: #fff; border-radius: 18px; padding: 6px; }
  .cover h1 { font-size: 38pt; color: #fff; line-height: 1.05; }
  .cover .tag { font-size: 16pt; opacity: 0.95; margin-top: 10px; font-weight: 500; }
  .cover .lead { font-size: 12.5pt; max-width: 150mm; margin-top: 18px; opacity: 0.95; }
  .cover-meta { font-size: 10.5pt; opacity: 0.9; }
  .pill {
    display: inline-block; background: rgba(255,255,255,0.18);
    border: 1px solid rgba(255,255,255,0.35);
    padding: 4px 12px; border-radius: 999px; font-size: 10pt; margin-right: 6px; margin-top: 14px;
  }
  .toc { padding-top: 4px; }
  .toc ol { padding-left: 22px; }
  .toc li { margin: 7px 0; font-size: 12pt; }
  .grid2 { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin: 10px 0 14px; }
  .card {
    border: 1px solid #e2e8f0; border-radius: 12px; padding: 12px 14px;
    background: #f8fafc; page-break-inside: avoid;
  }
  .card h3 { margin-top: 0; }
  .card strong { color: #1976d2; }
  .shot { page-break-inside: avoid; margin: 8px 0 14px; text-align: center; }
  .shot img {
    max-width: 100%; height: auto;
    max-height: 168mm;
    object-fit: contain;
    border-radius: 10px;
    box-shadow: 0 8px 28px rgba(15, 23, 42, 0.16);
    border: 1px solid #e2e8f0;
  }
  .shot.phone img {
    max-width: 78mm;
    max-height: 175mm;
    border-radius: 22px;
    border: 3px solid #0f172a;
  }
  .shot figcaption {
    font-size: 9.5pt; color: #475569; margin-top: 7px; font-style: italic;
  }
  .note {
    background: #eff6ff; border-left: 4px solid #1976d2;
    padding: 8px 12px; border-radius: 0 8px 8px 0;
    font-size: 10pt; margin: 10px 0 14px;
  }
  .warn {
    background: #fff7ed; border-left: 4px solid #f97316;
    padding: 8px 12px; border-radius: 0 8px 8px 0;
    font-size: 10pt; margin: 10px 0 14px;
  }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 14px; font-size: 10.5pt; }
  th, td { border: 1px solid #e2e8f0; padding: 6px 8px; text-align: left; vertical-align: top; }
  th { background: #1976d2; color: #fff; font-weight: 600; }
  tr:nth-child(even) td { background: #f8fafc; }
  .k { color: #1976d2; font-weight: 700; }
  footer.page-end { color: #64748b; font-size: 9pt; margin-top: 24px; }
</style>
</head>
<body>

<section class="cover">
  <div>
    <div class="cover-brand">
      <img src="emblem.png" alt="Easy Dunya" />
      <div>
        <div style="font-size:13pt;letter-spacing:.18em;text-transform:uppercase;opacity:.85">Dossier de présentation</div>
        <div style="font-size:18pt;font-weight:800">Easy Dunya</div>
      </div>
    </div>
    <h1 style="margin-top:36px">Le transport<br>interurbain simplifié</h1>
    <div class="tag">Plateforme digitale de covoiturage et d’agences en Mauritanie</div>
    <p class="lead">
      Easy Dunya digitalise les garages mauritaniens sans les remplacer :
      les passagers réservent à l’avance, les chauffeurs publient leurs trajets,
      les agences vendent au guichet. Paiement en espèces à bord, application
      bilingue français / arabe.
    </p>
    <div>
      <span class="pill">Passagers</span>
      <span class="pill">Chauffeurs</span>
      <span class="pill">Agences</span>
      <span class="pill">Administration</span>
    </div>
  </div>
  <div class="cover-meta">
    <div>Application web, Android et iOS · easydunya.netlify.app</div>
    <div>Décembre 2026 · Contact : 44 03 05 11</div>
    <div>Adam Ba &amp; Maimouna Dia</div>
  </div>
</section>

<section class="toc">
  <h1>Sommaire</h1>
  <ol>
    <li>Qu’est-ce qu’Easy Dunya ?</li>
    <li>Les quatre espaces de l’application</li>
    <li>Parcours passager — captures d’écran</li>
    <li>Espace chauffeur</li>
    <li>Espace agence — captures d’écran</li>
    <li>Administration Easy Dunya</li>
    <li>Français et arabe (RTL)</li>
    <li>Technique, stores et contact</li>
  </ol>
  <div class="note">
    Les captures <strong>passager</strong> ont été prises sur l’application en production
    (<a href="https://easydunya.netlify.app">easydunya.netlify.app</a>) le 2 décembre 2026.
    Les captures <strong>agence</strong> montrent l’interface réelle avec des données d’exemple
    (agence SAHEL) pour illustrer chaque écran métier.
  </div>
</section>

<h2>1. Qu’est-ce qu’Easy Dunya ?</h2>
<p>
  Easy Dunya est la plateforme mauritanienne de transport interurbain.
  Elle permet de réserver une place entre les villes du pays — Nouakchott,
  Nouadhibou, Boghé, Kaédi, Néma, Atar, Kiffa et des dizaines d’autres gares —
  sans attendre que le véhicule se remplisse au garage.
</p>
<div class="grid2">
  <div class="card">
    <h3>Pour le passager</h3>
    <ul>
      <li>Recherche par ville, date et nombre de places</li>
      <li>Réservation avec ou sans compte</li>
      <li>Code de confirmation à présenter au chauffeur / à l’agence</li>
      <li>Paiement en espèces à bord (Bankily, Masrvi, Sedad côté agence)</li>
      <li>Vérification d’une réservation par code</li>
    </ul>
  </div>
  <div class="card">
    <h3>Pour l’offre de transport</h3>
    <ul>
      <li><strong>Chauffeurs</strong> indépendants validés par Easy Dunya</li>
      <li><strong>Agences</strong> : départs, plan de sièges, guichet, embarquement</li>
      <li>Carte de Mauritanie avec les villes actives</li>
      <li>Suivi GPS du voyage en cours</li>
      <li>Application installable (PWA, Play Store, App Store)</li>
    </ul>
  </div>
</div>
<table>
  <tr><th>Élément</th><th>Détail</th></tr>
  <tr><td>Nom</td><td>Easy Dunya</td></tr>
  <tr><td>Pays</td><td>Mauritanie — villes et gares interurbaines</td></tr>
  <tr><td>Langues</td><td>Français et arabe (affichage de droite à gauche)</td></tr>
  <tr><td>Monnaie</td><td>MRU (ouguiya)</td></tr>
  <tr><td>Site</td><td>https://easydunya.netlify.app</td></tr>
  <tr><td>Identifiant mobile</td><td>app.easydunya (Android / iOS Capacitor)</td></tr>
  <tr><td>Contact</td><td>44 03 05 11</td></tr>
</table>

<h2>2. Les quatre espaces</h2>
<table>
  <tr><th>Espace</th><th>Qui se connecte</th><th>Ce qu’il fait</th></tr>
  <tr>
    <td><span class="k">Passager</span></td>
    <td>Téléphone + mot de passe, ou réservation invité</td>
    <td>Cherche un trajet, réserve, suit sa place, vérifie le code</td>
  </tr>
  <tr>
    <td><span class="k">Chauffeur</span></td>
    <td>Compte créé et validé par l’admin Easy Dunya</td>
    <td>Publie un voyage, accepte les demandes, partage le GPS, encaisse à bord</td>
  </tr>
  <tr>
    <td><span class="k">Agence</span></td>
    <td>Identifiant fourni par Easy Dunya (ex. sahel)</td>
    <td>Publie des départs, vend au guichet, gère les sièges et l’embarquement</td>
  </tr>
  <tr>
    <td><span class="k">Admin</span></td>
    <td>Compte administrateur Easy Dunya</td>
    <td>Valide les chauffeurs, réserve pour un appelant, gère villes, prix, agences</td>
  </tr>
</table>

<h2>3. Parcours passager</h2>
<h3>3.1 Accueil — recherche d’un voyage</h3>
<p>
  L’écran d’accueil est pensé mobile d’abord. Le passager choisit le départ,
  l’arrivée, la date et le nombre de passagers, puis lance la recherche.
  Les voyages d’agences et de chauffeurs apparaissent dans la même liste.
</p>
${shot("13-accueil-mobile", "Accueil mobile — recherche Nouakchott → Boghé", "phone")}
${shot("01-accueil-desktop", "Même écran sur ordinateur, avec les voyages du jour")}
${shot("02-recherche-resultats", "Résultat filtré : 1 voyage agence Nouakchott → Boghé, 14 places, 700 MRU")}

<h3>3.2 Carte de Mauritanie</h3>
<p>
  L’onglet « Sur la carte » montre les villes desservies. Un point orange
  indique un départ actif. Le passager peut aussi ouvrir la page Recherche
  complète (villes + carte).
</p>
${shot("03-carte-voyages", "Carte interactive : Nouakchott actif, autres gares en gris")}
${shot("12-page-recherche", "Page Recherche : filtres ville / date + carte des voyages")}

<h3>3.3 Fiche voyage et réservation</h3>
<p>
  Un tap sur un résultat ouvre le détail : agence ou chauffeur, horaire,
  prix, places libres, point de rendez-vous. Le passager choisit le nombre
  de sièges, saisit son nom et son téléphone (réservation sans compte),
  puis reçoit un code de confirmation.
</p>
${shot("04-detail-voyage", "Fiche Agence SAHEL — Nouakchott → Boghé, 700 MRU, 14 places, rendez-vous Gare routière Tevragh Zeina")}
<div class="note">
  Pour un voyage chauffeur, la localisation GPS du passager est demandée
  afin d’indiquer le quartier de prise en charge. Pour un voyage d’agence,
  le rendez-vous se fait au point de départ de l’agence (pas de GPS obligatoire).
</div>

<h3>3.4 Connexion et inscription</h3>
<p>
  Un seul écran de connexion sert les passagers (téléphone), l’administrateur
  (email) et le personnel d’agence (identifiant). L’inscription publique
  crée un compte <strong>passager</strong>. Les comptes chauffeurs sont créés
  par Easy Dunya.
</p>
${shot("14-connexion-mobile", "Connexion mobile", "phone")}
${shot("06-inscription", "Création de compte passager (nom, téléphone, mot de passe)")}
${shot("05-connexion", "Connexion bureau — téléphone, email admin ou identifiant agence")}

<h3>3.5 Vérifier une réservation</h3>
<p>
  Avec le code reçu (ex. K3MX72 pour un chauffeur, ED-SAH-XXXXX pour une agence),
  le passager retrouve sa place, le statut et le reçu.
</p>
${shot("07-verifier-reservation", "Page « Vérifier ma réservation » — saisie du code")}

<h3>3.6 À propos et confidentialité</h3>
<p>
  Pages publiques, exigées par Google Play et l’App Store : présentation
  de la plateforme, conditions d’utilisation, politique de confidentialité
  (données collectées, GPS uniquement application ouverte, suppression de compte).
</p>
${shot("08-a-propos", "Page À propos — positionnement, statistiques, appel à rechercher un voyage")}
${shot("09-confidentialite", "Politique de confidentialité v1 — contact 44030511")}

<h2>4. Espace chauffeur</h2>
<p>
  Le chauffeur se connecte avec le téléphone fourni par l’admin. Tant que
  son statut n’est pas « Approuvé », il ne peut pas publier. Une fois validé :
</p>
<ul>
  <li><strong>Publier un voyage</strong> — villes, date (matin / soir), places, tarif conseillé selon la distance, point GPS de départ</li>
  <li><strong>Gérer les demandes</strong> — accepter ou refuser, appeler le passager, voir le quartier sur la carte</li>
  <li><strong>Un seul voyage actif</strong> — il faut terminer le trajet en cours avant d’en publier un autre</li>
  <li><strong>GPS obligatoire</strong> — visible des passagers ; fin de voyage possible à moins de 500 m de la destination</li>
  <li><strong>Gains</strong> — brut, commission Easy Dunya (6 % au-delà de 100 km, sinon 100 MRU), net</li>
  <li><strong>Véhicules</strong> — enregistrés par l’administrateur (marque, modèle, plaque, places)</li>
</ul>
<div class="warn">
  Les écrans chauffeur et admin sont protégés par connexion. Ils n’apparaissent
  pas ici pour ne pas exposer de comptes réels. Le parcours se teste avec un
  compte chauffeur validé fourni par Easy Dunya.
</div>

<h2>5. Espace agence</h2>
<p>
  L’agence se connecte avec un identifiant (pas un numéro de téléphone).
  Le propriétaire voit tout le menu ; un employé guichet ne voit que la
  vente, les réservations et l’embarquement.
</p>
${shot("33-agence-mobile", "Tableau de bord agence sur téléphone", "phone")}
${shot("20-agence-tableau", "Tableau SAHEL : 2 départs, 3 réservations, ventes guichet 2 250 MRU")}

<h3>5.1 Départs</h3>
<p>
  Liste des départs à venir, passés et annulés. Chaque départ a un véhicule,
  un chauffeur obligatoire, un prix, éventuellement des arrêts (ex. Aleg, Kiffa
  sur Nouakchott → Néma).
</p>
${shot("21-agence-departs", "Départs SAHEL — Nouakchott → Néma via Aleg / Kiffa, et Nouakchott → Boghé")}

<h3>5.2 Plan de sièges</h3>
<p>
  Carte des places colorée par canal (application / guichet). Pour un trajet
  multi-arrêts, l’occupation est calculée par tronçon.
</p>
${shot("22-agence-places", "Plan de sièges Nouakchott → Néma : places app (bleu), guichet (orange), libres")}

<h3>5.3 Réservations</h3>
<p>
  Toutes les ventes : code ED-SAH-…, nom, téléphone, places, canal, statut, total.
  Filtre par nom, statut ou canal.
</p>
${shot("23-agence-reservations", "Liste des réservations avec codes de billets et totaux en MRU")}

<h3>5.4 Guichet</h3>
<p>
  Vente au comptoir en 3 étapes : départ → places → passager. Les dernières
  ventes s’affichent à droite avec le code à donner au voyageur.
</p>
${shot("24-agence-guichet", "Guichet : choix du départ et dernières ventes (Awa Diallo, Sidi Ould Vall)")}

<h3>5.5 Embarquement</h3>
<p>
  Le contrôleur saisit le code du billet (ou le lira plus tard au QR) et
  marque le passager « À bord ».
</p>
${shot("25-agence-embarquement", "Embarquement du départ Nouakchott → Néma — liste à contrôler")}

<h3>5.6 Rapports, flotte, équipe</h3>
${shot("26-agence-rapports", "Rapports : CA encaissé, canaux application / guichet, export CSV")}
${shot("27-agence-vehicules", "Véhicules : Toyota HiAce 15 places, Hyundai County 14 places")}
${shot("28-agence-chauffeurs", "Chauffeurs de l’agence, chacun rattaché à un véhicule")}
${shot("29-agence-equipe", "Équipe : propriétaire + employé guichet avec droits distincts")}
${shot("30-agence-parametres", "Paramètres : adresse, téléphone, délai et frais d’annulation passager")}

<h2>6. Administration Easy Dunya</h2>
<p>
  Réservé à l’équipe Easy Dunya. Après connexion admin, le tableau de bord
  affiche utilisateurs, chauffeurs, voyages, réservations et commissions.
</p>
<ul>
  <li><strong>Réserver</strong> — prise d’appel : l’admin réserve pour un passager sans compte (mot de passe ES + numéro)</li>
  <li><strong>Agences</strong> — validation / suspension des agences partenaires</li>
  <li><strong>Chauffeurs</strong> — approuver, refuser ou suspendre</li>
  <li><strong>Voyages</strong> — suivi de tous les trajets publiés</li>
  <li><strong>Prix villes</strong> — tarifs de référence entre paires de villes</li>
  <li><strong>Utilisateurs</strong> — liste des comptes (passagers, chauffeurs, admin)</li>
</ul>

<h2>7. Français et arabe</h2>
<p>
  Un bouton FR / ع bascule toute l’interface. En arabe, la mise en page
  passe de droite à gauche (RTL) : menus, champs, cartes et espace agence.
</p>
${shot("15-accueil-arabe", "Accueil passager en arabe (RTL) sur mobile", "phone")}
${shot("16-accueil-arabe-desktop", "Accueil arabe sur ordinateur — نواكشوط → بوغى")}
${shot("32-agence-arabe", "Espace agence SAHEL entièrement en arabe (لوحة، المغادرات، المقاعد…)")}

<h2>8. Technique, stores et contact</h2>
<table>
  <tr><th>Couche</th><th>Choix</th></tr>
  <tr><td>Application</td><td>React 18, TypeScript, Vite, Tailwind — PWA installable</td></tr>
  <tr><td>Mobile</td><td>Capacitor 8, package app.easydunya, charge le site Netlify</td></tr>
  <tr><td>Données</td><td>Supabase (PostgreSQL, Auth, Realtime) — projet eu-west-1</td></tr>
  <tr><td>Cartes</td><td>Google Maps + Leaflet</td></tr>
  <tr><td>Hébergement web</td><td>Netlify — https://easydunya.netlify.app</td></tr>
  <tr><td>Stores</td><td>Google Play (test fermé 12 testeurs / 14 jours) et App Store</td></tr>
</table>
<div class="grid2">
  <div class="card">
    <h3>Ce que le passager peut tester</h3>
    <ul>
      <li>Ouvrir easydunya.netlify.app</li>
      <li>Chercher Nouakchott → Boghé / Néma</li>
      <li>Ouvrir une fiche et voir le prix</li>
      <li>Passer l’interface en arabe</li>
      <li>Créer un compte passager</li>
    </ul>
  </div>
  <div class="card">
    <h3>Compte de test stores</h3>
    <ul>
      <li>Passager : téléphone mauritanien réel</li>
      <li>Chauffeur : compte validé fourni par Easy Dunya</li>
      <li>Agence : identifiant fourni (guichet / propriétaire)</li>
      <li>Suppression de compte : Profil → Supprimer mon compte</li>
    </ul>
  </div>
</div>
<p>
  <strong>Contact officiel</strong> : 44 03 05 11<br>
  <strong>Site</strong> : https://easydunya.netlify.app<br>
  <strong>Confidentialité</strong> : https://easydunya.netlify.app/confidentialite<br>
  <strong>CGU</strong> : https://easydunya.netlify.app/cgu
</p>
<p class="footer page-end">
  Easy Dunya — dossier de présentation, décembre 2026. Document interne / stores / partenaires.
  Captures passager : production. Captures agence : interface réelle, données d’illustration.
</p>
</body>
</html>`;

writeFileSync(join(HTML_DIR, "index.html"), html, "utf8");

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/local/bin/google-chrome",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
  headless: true,
});
const page = await browser.newPage();
await page.goto(`file://${join(HTML_DIR, "index.html")}`, { waitUntil: "load" });
await page.waitForTimeout(500);
const pdfPath = join(OUT_DIR, "Easy-Dunya-Presentation.pdf");
await page.pdf({
  path: pdfPath,
  printBackground: true,
  preferCSSPageSize: true,
  displayHeaderFooter: true,
  headerTemplate: `<div></div>`,
  footerTemplate: `
    <div style="font-size:8px;width:100%;padding:0 16mm 2mm;color:#64748b;display:flex;justify-content:space-between;font-family:sans-serif;">
      <span>Easy Dunya — dossier de présentation</span>
      <span><span class="pageNumber"></span> / <span class="totalPages"></span></span>
    </div>`,
});
await browser.close();

copyFileSync(pdfPath, join(ART, "Easy-Dunya-Presentation.pdf"));
console.log("PDF", pdfPath);
