/**
 * Captures d'écran Easy Dunya pour le dossier PDF.
 * 1) Pages publiques production
 * 2) Espace agence en démo locale (sans écrire dans Supabase)
 */
import { chromium } from "playwright";
import { mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = join(dirname(fileURLToPath(import.meta.url)), "..");
const OUT = process.env.SHOT_DIR || "/tmp/ed-guide-shots";
const PROD = "https://easydunya.netlify.app";
const LOCAL = process.env.LOCAL_URL || "http://127.0.0.1:5179";

mkdirSync(OUT, { recursive: true });

async function dismissOverlays(page) {
  const labels = ["Plus tard", "Refuser", "Fermer", "OK", "Accepter"];
  for (const label of labels) {
    const btn = page.getByRole("button", { name: label }).first();
    if (await btn.isVisible().catch(() => false)) {
      await btn.click({ timeout: 800 }).catch(() => {});
    }
  }
}

async function ready(page, extraMs = 900) {
  await page.waitForLoadState("domcontentloaded");
  await page.waitForTimeout(extraMs);
  await dismissOverlays(page);
}

async function shot(page, name, opts = {}) {
  const path = join(OUT, `${name}.png`);
  await page.screenshot({
    path,
    type: "png",
    fullPage: Boolean(opts.fullPage),
    animations: "disabled",
  });
  console.log("saved", name);
}

async function forceLang(page, lang) {
  await page.evaluate((l) => {
    try {
      localStorage.setItem("i18nextLng", l);
    } catch {
      /* ignore */
    }
    document.documentElement.setAttribute("lang", l);
    document.documentElement.setAttribute("dir", l === "ar" ? "rtl" : "ltr");
  }, lang);
}

async function withContext(browser, { width, height, isMobile }) {
  return browser.newContext({
    viewport: { width, height },
    deviceScaleFactor: isMobile ? 2 : 1.5,
    locale: "fr-FR",
    timezoneId: "Africa/Nouakchott",
    isMobile,
    hasTouch: isMobile,
    userAgent: isMobile
      ? "Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Mobile/15E148 Safari/604.1"
      : undefined,
    geolocation: { latitude: 18.0735, longitude: -15.9582 },
    permissions: ["geolocation"],
  });
}

async function captureProduction(browser) {
  const desktop = await withContext(browser, { width: 1280, height: 900, isMobile: false });
  const mobile = await withContext(browser, { width: 390, height: 844, isMobile: true });

  const d = await desktop.newPage();
  await d.goto(PROD, { waitUntil: "networkidle", timeout: 90000 });
  await forceLang(d, "fr");
  await d.reload({ waitUntil: "networkidle" });
  await ready(d, 1800);
  await shot(d, "01-accueil-desktop");
  await shot(d, "01b-accueil-desktop-complet", { fullPage: true });

  const searchBtn = d.getByRole("button", { name: /Rechercher/i }).first();
  if (await searchBtn.isVisible().catch(() => false)) {
    await searchBtn.click();
    await ready(d, 1500);
    await shot(d, "02-recherche-resultats");
  }

  const mapTab = d.getByRole("button", { name: /carte/i }).first();
  if (await mapTab.isVisible().catch(() => false)) {
    await mapTab.click();
    await ready(d, 2200);
    await shot(d, "03-carte-voyages");
  }

  const tripLink = d.locator('a[href^="/trips/"], a[href^="/agence/voyage/"]').first();
  if (await tripLink.count()) {
    await tripLink.click();
    await ready(d, 1800);
    await shot(d, "04-detail-voyage");
  }

  await d.goto(`${PROD}/login`, { waitUntil: "networkidle", timeout: 60000 });
  await ready(d, 800);
  await shot(d, "05-connexion");

  await d.goto(`${PROD}/register`, { waitUntil: "networkidle", timeout: 60000 });
  await ready(d, 800);
  await shot(d, "06-inscription");

  await d.goto(`${PROD}/check`, { waitUntil: "networkidle", timeout: 60000 });
  await ready(d, 800);
  await shot(d, "07-verifier-reservation");

  await d.goto(`${PROD}/a-propos`, { waitUntil: "networkidle", timeout: 60000 });
  await ready(d, 1200);
  await shot(d, "08-a-propos");
  await shot(d, "08b-a-propos-complet", { fullPage: true });

  await d.goto(`${PROD}/confidentialite`, { waitUntil: "networkidle", timeout: 60000 });
  await ready(d, 800);
  await shot(d, "09-confidentialite");

  await d.goto(`${PROD}/cgu`, { waitUntil: "networkidle", timeout: 60000 });
  await ready(d, 800);
  await shot(d, "10-cgu");

  await d.goto(`${PROD}/forgot-password`, { waitUntil: "networkidle", timeout: 60000 });
  await ready(d, 800);
  await shot(d, "11-mot-de-passe-oublie");

  await d.goto(`${PROD}/search`, { waitUntil: "networkidle", timeout: 60000 });
  await ready(d, 1500);
  await shot(d, "12-page-recherche");

  const m = await mobile.newPage();
  await m.goto(PROD, { waitUntil: "networkidle", timeout: 90000 });
  await forceLang(m, "fr");
  await m.reload({ waitUntil: "networkidle" });
  await ready(m, 1800);
  await shot(m, "13-accueil-mobile");
  await shot(m, "13b-accueil-mobile-complet", { fullPage: true });

  await m.goto(`${PROD}/login`, { waitUntil: "networkidle", timeout: 60000 });
  await ready(m, 800);
  await shot(m, "14-connexion-mobile");

  await m.goto(PROD, { waitUntil: "networkidle", timeout: 90000 });
  await forceLang(m, "ar");
  await m.reload({ waitUntil: "networkidle" });
  await ready(m, 1800);
  const arBtn = m.getByRole("button", { name: "ع" }).first();
  if (await arBtn.isVisible().catch(() => false)) await arBtn.click().catch(() => {});
  await ready(m, 1200);
  await shot(m, "15-accueil-arabe");

  await d.goto(PROD, { waitUntil: "networkidle", timeout: 90000 });
  await forceLang(d, "ar");
  await d.reload({ waitUntil: "networkidle" });
  await ready(d, 1800);
  const arDesk = d.getByRole("button", { name: "ع" }).first();
  if (await arDesk.isVisible().catch(() => false)) await arDesk.click().catch(() => {});
  await ready(d, 1200);
  await shot(d, "16-accueil-arabe-desktop");

  await desktop.close();
  await mobile.close();
}

async function captureAgency(browser) {
  const ctx = await withContext(browser, { width: 1280, height: 900, isMobile: false });
  const page = await ctx.newPage();
  page.setDefaultTimeout(15000);
  await page.goto(`${LOCAL}/login`, { waitUntil: "domcontentloaded", timeout: 30000 });
  await forceLang(page, "fr");
  await ready(page, 1200);

  const ident = page.locator("input").first();
  await ident.waitFor({ state: "visible", timeout: 20000 });
  await ident.fill("sahel");
  await page.locator('input[type="password"]').fill("demo1234");
  await page.getByRole("button", { name: /Se connecter|Connexion/i }).click();
  await page.waitForURL(/\/agence/, { timeout: 25000 });
  await ready(page, 1200);
  await shot(page, "20-agence-tableau");

  const pages = [
    ["/agence/departs", "21-agence-departs"],
    ["/agence/places", "22-agence-places"],
    ["/agence/reservations", "23-agence-reservations"],
    ["/agence/guichet", "24-agence-guichet"],
    ["/agence/embarquement", "25-agence-embarquement"],
    ["/agence/rapports", "26-agence-rapports"],
    ["/agence/vehicules", "27-agence-vehicules"],
    ["/agence/chauffeurs", "28-agence-chauffeurs"],
    ["/agence/equipe", "29-agence-equipe"],
    ["/agence/parametres", "30-agence-parametres"],
  ];
  for (const [path, name] of pages) {
    await page.goto(`${LOCAL}${path}`, { waitUntil: "domcontentloaded", timeout: 20000 });
    await ready(page, 900);
    await shot(page, name);
  }

  await page.goto(`${LOCAL}/agence/departs`, { waitUntil: "domcontentloaded" });
  await ready(page, 700);
  const publish = page.getByRole("button", { name: /^Publier$/ }).first();
  if (await publish.isVisible().catch(() => false)) {
    await publish.click();
    await ready(page, 700);
    await shot(page, "31-agence-publier-depart");
  }

  await page.goto(`${LOCAL}/agence`, { waitUntil: "domcontentloaded" });
  await forceLang(page, "ar");
  const ar = page.getByRole("button", { name: "ع" }).first();
  if (await ar.isVisible().catch(() => false)) await ar.click();
  await ready(page, 1000);
  await shot(page, "32-agence-arabe");

  const mobile = await withContext(browser, { width: 390, height: 844, isMobile: true });
  const m = await mobile.newPage();
  await m.goto(`${LOCAL}/login`, { waitUntil: "domcontentloaded", timeout: 20000 });
  await m.locator("input").first().fill("sahel");
  await m.locator('input[type="password"]').fill("demo1234");
  await m.getByRole("button", { name: /Se connecter|Connexion/i }).click();
  await m.waitForURL(/\/agence/, { timeout: 20000 });
  await ready(m, 1000);
  await shot(m, "33-agence-mobile");

  await ctx.close();
  await mobile.close();
}

const browser = await chromium.launch({
  executablePath: process.env.CHROME || "/usr/local/bin/google-chrome",
  args: ["--no-sandbox", "--disable-dev-shm-usage"],
  headless: true,
});

try {
  if (!process.env.SKIP_PROD) {
    console.log("== production ==");
    await captureProduction(browser);
  }
  if (!process.env.SKIP_AGENCY) {
    console.log("== agency local ==");
    await captureAgency(browser);
  }
} finally {
  await browser.close();
}
console.log("done", OUT);
