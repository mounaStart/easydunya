#!/usr/bin/env python3
"""Génère le PDF récap Play Console pour recreer la fiche app.easydunya."""
from __future__ import annotations

from datetime import datetime, timezone
from pathlib import Path

from fpdf import FPDF

OUT = Path(__file__).resolve().parent / "RECAP-PLAY-CONSOLE-NOUVELLE-APP.pdf"
ART = Path("/opt/cursor/artifacts/RECAP-PLAY-CONSOLE-NOUVELLE-APP.pdf")
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FONTB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"


class PDF(FPDF):
    def header(self) -> None:
        if self.page_no() == 1:
            return
        self.set_font("DejaVu", "", 8)
        self.set_text_color(100, 100, 100)
        self.cell(
            0,
            6,
            "Easy Dunya - Recap Play Console (nouvelle app app.easydunya)",
            align="L",
        )
        self.ln(8)

    def footer(self) -> None:
        self.set_y(-12)
        self.set_font("DejaVu", "", 8)
        self.set_text_color(120, 120, 120)
        self.cell(0, 8, f"Page {self.page_no()}/{{nb}}", align="C")

    def h1(self, text: str) -> None:
        self.set_x(self.l_margin)
        self.set_font("DejaVu", "B", 16)
        self.set_text_color(20, 70, 120)
        self.multi_cell(0, 8, text)
        self.ln(2)

    def h2(self, text: str) -> None:
        self.set_x(self.l_margin)
        self.ln(3)
        self.set_font("DejaVu", "B", 12)
        self.set_text_color(30, 30, 30)
        self.multi_cell(0, 7, text)
        self.ln(1)

    def h3(self, text: str) -> None:
        self.set_x(self.l_margin)
        self.ln(1)
        self.set_font("DejaVu", "B", 10)
        self.set_text_color(40, 40, 40)
        self.multi_cell(0, 6, text)

    def body(self, text: str) -> None:
        self.set_x(self.l_margin)
        self.set_font("DejaVu", "", 10)
        self.set_text_color(20, 20, 20)
        self.multi_cell(0, 5.5, text)
        self.ln(1)

    def bullet(self, text: str) -> None:
        self.set_x(self.l_margin)
        self.set_font("DejaVu", "", 10)
        self.set_text_color(20, 20, 20)
        self.multi_cell(0, 5.5, f"- {text}")

    def kv(self, key: str, value: str) -> None:
        self.set_x(self.l_margin)
        self.set_font("DejaVu", "B", 10)
        self.set_text_color(20, 20, 20)
        self.multi_cell(0, 5.5, f"{key} :")
        self.set_x(self.l_margin)
        self.set_font("DejaVu", "", 10)
        self.multi_cell(0, 5.5, f"    {value}")
        self.ln(0.5)

    def warn(self, text: str) -> None:
        self.set_x(self.l_margin)
        self.set_fill_color(255, 243, 205)
        self.set_font("DejaVu", "B", 10)
        self.set_text_color(120, 70, 0)
        self.multi_cell(0, 6, text, fill=True)
        self.ln(2)
        self.set_text_color(20, 20, 20)


def main() -> None:
    pdf = PDF()
    pdf.alias_nb_pages()
    pdf.add_font("DejaVu", "", FONT)
    pdf.add_font("DejaVu", "B", FONTB)
    pdf.set_auto_page_break(auto=True, margin=16)
    pdf.set_margins(16, 16, 16)
    pdf.add_page()

    now = datetime.now(timezone.utc).strftime("%Y-%m-%d %H:%M UTC")

    pdf.h1("Easy Dunya - Recap configuration Google Play")
    pdf.body(
        "Document de reprise pour recreer la fiche avec le BON package.\n"
        f"Genere le {now}"
    )
    pdf.warn(
        "NE PAS reutiliser com.exemple.easydunya. Creer une NOUVELLE appli. "
        "Le package vient du AAB = app.easydunya"
    )

    pdf.h2("1. Creation de l'application")
    pdf.kv("Nom", "Easy Dunya")
    pdf.kv("Langue par defaut", "Francais (France)")
    pdf.kv("Type", "Application (pas jeu)")
    pdf.kv("Gratuit / Payant", "Gratuit")
    pdf.kv("Package (via AAB)", "app.easydunya")
    pdf.kv("Declarations", "Accepter regles Play + lois export US")

    pdf.h2("2. Fiche Play Store principale (FR)")
    pdf.kv("Titre", "Easy Dunya")
    pdf.kv(
        "Description courte (~80 car.)",
        "Voyages interurbains en Mauritanie - reservez votre place.",
    )
    pdf.body("Description longue (a coller) :")
    pdf.body(
        "Easy Dunya facilite les voyages interurbains en Mauritanie.\n\n"
        "Recherchez un trajet, reservez votre place, suivez le voyage et restez "
        "en contact avec le chauffeur ou l'agence.\n\n"
        "Fonctionnalites :\n"
        "- Recherche de trajets entre villes\n"
        "- Reservation passager (compte telephone + mot de passe)\n"
        "- Suivi GPS pendant le voyage (avec autorisation)\n"
        "- Espace chauffeur et agences partenaires\n"
        "- Notifications de reservation\n\n"
        "Politique de confidentialite : https://easydunya.netlify.app/confidentialite\n"
        "Conditions d'utilisation : https://easydunya.netlify.app/cgu"
    )

    pdf.h2("3. Medias a uploader")
    pdf.body("Dossier local du projet : play-store-assets/")
    for line in [
        "icon-512.png - Icone 512x512",
        "feature-graphic-1024x500.png (ou .jpg) - Banniere presentation 1024x500",
        "01-accueil.png - Capture 1 (accueil)",
        "02-recherche.png - Capture 2 (recherche)",
        "03-connexion.png - Capture 3 (connexion)",
        "04-inscription.png - Capture 4 (inscription)",
        "05-a-propos.png - Capture 5 (a propos)",
    ]:
        pdf.bullet(line)
    pdf.body(
        "Ordre captures telephone : 01 -> 05 (PAS la banniere desert en capture). "
        "Tablette / pliable / XR : laisser vide si non requis."
    )

    pdf.h2("4. Parametres fiche")
    pdf.kv("Categorie", "Voyages et guides locaux (Travel & Local)")
    pdf.kv("Tags (optionnel)", "voyages, transport, reservation")
    pdf.kv("E-mail contact", "easydunya.mr@gmail.com")
    pdf.kv("Telephone", "+222 44 03 05 11")
    pdf.kv("Site Web", "https://easydunya.netlify.app")
    pdf.kv("Marketing externe", "Laisser coche si promo hors Play souhaitee")

    pdf.h2("5. Politique / CGU / Suppression compte")
    pdf.kv(
        "Politique de confidentialite",
        "https://easydunya.netlify.app/confidentialite",
    )
    pdf.kv("Conditions d'utilisation", "https://easydunya.netlify.app/cgu")
    pdf.kv(
        "URL suppression de compte",
        "https://easydunya.netlify.app/confidentialite",
    )
    pdf.kv("Suppression in-app", "Profil -> Supprimer mon compte")
    pdf.kv("Suppression partielle sans compte", "Non")

    pdf.h2("6. Public cible et contenu")
    pdf.kv("Tranches d'age", "18 ans et plus UNIQUEMENT")
    pdf.warn(
        "Ne PAS cocher 5 / 6-8 / 9-12 / 13-15 / 16-17 - sinon regles Familles "
        "(GPS + telephone = risque rejet)."
    )
    pdf.kv("Publicite", "Non")
    pdf.kv("Statut professionnel sur cette appli", "Oui")

    pdf.h2("7. Classification IARC (reponses)")
    pdf.kv("Categorie questionnaire", "Tous les autres types d'applications")
    for key, value in [
        ("Contenu dans le paquet (sexe/violence/langage)", "Non"),
        ("Partage de contenu utilisateur (chat/voix/images)", "Non"),
        ("Contenu en ligne (catalogue trajets serveur)", "Oui"),
        ("Violence", "Non"),
        ("Sexualite", "Non"),
        ("Langue choquante", "Non"),
        ("Substances reglementees", "Non"),
        ("Produits / activites lies a l'age", "Non"),
        ("Partage de position precise avec d'autres utilisateurs", "Oui"),
        ("Achats d'articles numeriques", "Non"),
        ("Crypto / NFT / play-to-earn", "Non"),
        ("Navigateur Web / moteur de recherche", "Non"),
        ("Produit d'actualite ou d'education", "Non"),
        ("Symboles nazis / Coree sensible / terrorisme / crimes", "Non"),
    ]:
        pdf.kv(key, value)
    pdf.body(
        "Resultat attendu : PEGI 3 / Everyone / USK 0 / 3+ - "
        "Element interactif : Partage l'emplacement"
    )

    pdf.add_page()
    pdf.h2("8. Securite des donnees (Data safety)")

    pdf.h3("Collecte et securite")
    pdf.kv("L'appli collecte-t-elle des donnees ?", "Oui")
    pdf.kv("Donnees chiffrees en transfert ?", "Oui (HTTPS)")
    pdf.kv(
        "Creation de compte",
        "Nom d'utilisateur et mot de passe (telephone = nom d'utilisateur)",
    )
    pdf.kv("OAuth", "Non")
    pdf.kv("Case Autre", "Decochee")

    pdf.h3("Types de donnees a cocher UNIQUEMENT")
    for item in [
        "Emplacement -> Position approximative",
        "Emplacement -> Position exacte",
        "Informations personnelles -> Nom",
        "Informations personnelles -> Numero de telephone",
        "ID de l'appareil ou autres ID",
    ]:
        pdf.bullet(item)
    pdf.body(
        "Tout le reste a 0 : financier, sante, messages, photos, audio, "
        "fichiers, agenda, contacts, activite, web, perf."
    )

    pdf.h3("Usage - Position approximative")
    pdf.kv("Collectee", "Oui")
    pdf.kv("Partagee", "Non")
    pdf.kv("Ephemere seulement", "Non")
    pdf.kv("Obligatoire / optionnelle", "Optionnelle")
    pdf.kv("Pourquoi", "Fonctionnement de l'appli")
    pdf.kv("Liee a l'identite / compte", "Oui")

    pdf.h3("Usage - Position exacte")
    pdf.kv("Collectee", "Oui")
    pdf.kv("Partagee", "Oui (passager du trajet en cours)")
    pdf.kv("Ephemere seulement", "Non")
    pdf.kv("Obligatoire / optionnelle", "Optionnelle")
    pdf.kv("Pourquoi", "Fonctionnement de l'appli")
    pdf.kv("Liee a l'identite / compte", "Oui")

    pdf.h3("Usage - Nom et Telephone")
    pdf.kv("Collectee", "Oui")
    pdf.kv("Partagee", "Non (sauf necessaire trajet chauffeur/agence)")
    pdf.kv("Ephemere", "Non")
    pdf.kv("Obligatoire", "Oui")
    pdf.kv("Pourquoi", "Fonctionnement de l'appli + Gestion des comptes")
    pdf.kv("Liee au compte", "Oui")

    pdf.h3("Usage - ID appareil")
    pdf.kv("Collectee", "Oui")
    pdf.kv("Partagee", "Non")
    pdf.kv("Pourquoi", "Fonctionnement de l'appli (notifications push)")
    pdf.kv("Liee au compte", "Oui")

    pdf.h3("Ne PAS declarer")
    pdf.bullet("Vente de donnees")
    pdf.bullet("Publicite / marketing")
    pdf.bullet("Identifiant publicitaire (AD_ID retire du manifeste)")
    pdf.bullet("Localisation en arriere-plan")

    pdf.h2("9. Contenu IA (declaration)")
    pdf.body(
        "Si Play demande si du contenu a ete genere par IA pour la fiche : "
        "indiquer les medias generes/assistes (banniere, etc.) selon ce que "
        "tu as uploade. Les captures ecran app = captures reelles."
    )

    pdf.h2("10. Build AAB a uploader")
    pdf.kv("Workflow GitHub", "Actions -> Build Android APK -> Run workflow")
    pdf.kv("ref", "main")
    pdf.kv("capacitor_server_url", "https://easydunya.netlify.app")
    pdf.kv("Artifact Play", "EasyDunya-aab -> app-release.aab")
    pdf.kv("Package dans le binaire", "app.easydunya")
    pdf.body(
        "IMPORTANT : le 1er upload AAB fixe le package. "
        "Ne jamais regenerer le keystore."
    )

    pdf.h2("11. Tests obligatoires (apres nouvelle fiche)")
    pdf.bullet(
        "1) Tests internes : upload AAB + 1-2 Gmail, installer, "
        "verifier login/GPS/profil"
    )
    pdf.bullet("2) Tests fermes : >= 12 testeurs qui ACCEPTENT l'invitation")
    pdf.bullet("3) Laisser tourner 14 jours avec les 12 actifs")
    pdf.bullet("4) Demander acces production")
    pdf.bullet("5) Version Production -> Envoyer pour examen")

    pdf.h2("12. Identifiants de test pour Google (si demande)")
    pdf.body(
        "Preparer un compte passager de demo (telephone + mot de passe) a coller "
        "dans Identifiants de connexion pour Google - sans 2FA. "
        "Ne pas mettre un vrai compte admin."
    )

    pdf.h2("13. Ancienne appli com.exemple.easydunya")
    pdf.bullet("Ne plus l'utiliser")
    pdf.bullet("Ne pas y uploader l'AAB (rejet package)")
    pdf.bullet(
        "La supprimer plus tard si Play le propose (Parametres de l'appli)"
    )

    pdf.h2("14. Checklist rapide nouvelle appli")
    for i, text in enumerate(
        [
            "Creer appli Easy Dunya (FR, gratuit)",
            "Fiche FR : titre, descriptions, icone, banniere, captures 01-05",
            "Categorie Voyages + contacts + site",
            "URLs confidentialite + CGU",
            "Public 18+ seulement",
            "IARC (reponses section 7) -> Envoyer",
            "Data safety (section 8)",
            "Statut professionnel Oui + URL CGU",
            "Build AAB GitHub -> upload test interne",
            "Test ferme 12 testeurs / 14 jours",
            "Demander production",
        ],
        1,
    ):
        pdf.bullet(f"[{i:02d}] {text}")

    pdf.ln(4)
    pdf.set_x(pdf.l_margin)
    pdf.set_font("DejaVu", "", 9)
    pdf.set_text_color(80, 80, 80)
    pdf.multi_cell(
        0,
        5,
        "Fichier : play-store-assets/RECAP-PLAY-CONSOLE-NOUVELLE-APP.pdf",
    )

    OUT.parent.mkdir(parents=True, exist_ok=True)
    pdf.output(str(OUT))
    ART.parent.mkdir(parents=True, exist_ok=True)
    ART.write_bytes(OUT.read_bytes())
    print(f"Wrote {OUT} ({OUT.stat().st_size} bytes)")
    print(f"Copied {ART}")


if __name__ == "__main__":
    main()
