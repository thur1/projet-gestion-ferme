# AgriTrack — gestion d’élevage multi-fermes

Plateforme de pilotage d’élevage pour exploitations multi-fermes et multi-espèces : volailles (chair, pondeuses),
porcins, bovins (lait, viande), petits ruminants, lapins, poissons. Elle couvre le suivi technique, sanitaire,
reproductif, les stocks et l’économie de chaque lot, avec une saisie terrain rapide sur mobile.

## Fonctionnalités

| Module | Contenu |
| --- | --- |
| **Tableau de bord** | Cheptel, mortalité, ponte / lait / aliment, marge, comparaison à la période précédente, courbes journalières, alertes, agenda, performances par lot |
| **Saisie du jour** | Écran unique par lot (gros champs, mobile), mortalité, sorties, aliment (décompté du stock), œufs, lait, pesée, eau, température, progression de la journée |
| **Lots & troupeaux** | Fiche lot : effectif, âge, mortalité, GMQ, indice de consommation, taux de ponte, lait/tête/jour, marge et coût de revient ; courbes ; journal ; clôture / réouverture |
| **Bâtiments** | Capacité, occupation calculée, alerte de surpeuplement |
| **Santé** | Registre sanitaire (vaccins, traitements, maladies, visites), interventions planifiées, rappels, **délais d’attente**, prélèvement automatique en stock, export CSV |
| **Reproduction** | Chaleurs, IA / saillies, diagnostics, mises bas, sevrages ; date de mise bas calculée selon l’espèce |
| **Stocks** | Articles, journal de mouvements immuable, **coût moyen pondéré**, inventaires, seuils d’alerte, achat → dépense automatique |
| **Finances** | Recettes / dépenses par catégorie et par lot, graphiques mensuels, structure des charges, export |
| **Équipe & sécurité** | Organisations → fermes, rôles *Propriétaire / Gestionnaire / Opérateur / Lecteur*, invitation de membres, **journal d’audit** de toutes les écritures |
| **Terrain** | PWA installable, **saisie hors ligne** (file d’attente sur l’appareil, synchronisation automatique au retour du réseau), consultation hors ligne, formulaires en feuille glissante et tableaux en cartes sur mobile |
| **Assistant IA** | L’éleveur décrit sa ferme en français ; Claude propose bâtiments, lots et stocks, modifiables avant création (optionnel, voir ci-dessous) |
| **Productivité** | Palette de commandes **⌘K / Ctrl K** (ou `/`) : recherche de lots, navigation, actions rapides, changement de ferme ; parcours de démarrage guidé ; thème clair / sombre |

## Architecture

```
backend/    Django 5.2 LTS · DRF · SimpleJWT · PostgreSQL (SQLite en dev)
  apps/accounts    utilisateurs (e-mail), inscription, JWT, profil
  apps/farms       organisations, membres & rôles, fermes, bâtiments, journal d’audit
  apps/livestock   espèces, lots, saisies journalières, santé, reproduction
  apps/inventory   articles et mouvements de stock (services métier)
  apps/finance     opérations financières, synthèses
  apps/analytics   KPI, alertes, agenda, exports CSV
  apps/core        socle : modèles de base, rôles, périmètre par ferme, audit, données de démo
frontend/   React 19 · TypeScript · Vite · Tailwind · TanStack Query · React Hook Form · Recharts · PWA
            cmdk (palette) · vaul (bottom sheets) · motion (animations) · idb-keyval (file hors ligne)
```

Principes :

- **Multi-tenant** : chaque requête est restreinte aux fermes des organisations de l’utilisateur ; les références
  croisées entre fermes sont refusées. Le rôle minimal est vérifié pour chaque écriture.
- **Intégrité** : stocks mis à jour de manière transactionnelle (verrou de ligne), impossibles à rendre négatifs ;
  les mouvements liés à une saisie ou à un soin sont recalculés à chaque modification.
- **Traçabilité** : toute création, modification ou suppression est consignée (auteur, date, différences).

## Démarrage rapide (développement)

Prérequis : [uv](https://docs.astral.sh/uv/) et Node 20.19+ (ou 22.12+). Inutile d’installer Python : uv télécharge
automatiquement la version requise (3.12) et crée l’environnement virtuel.

Installer uv — Windows (PowerShell) : `powershell -ExecutionPolicy ByPass -c "irm https://astral.sh/uv/install.ps1 | iex"`
· macOS / Linux : `curl -LsSf https://astral.sh/uv/install.sh | sh`

```bash
cd backend
uv sync                               # Python 3.12 + dépendances (verrouillées dans uv.lock)
uv run python manage.py migrate
uv run python manage.py seed_demo     # compte de démonstration (prix en €)
# ou en franc CFA : uv run python manage.py seed_demo --reset --devise XAF
uv run python manage.py runserver
```

Ajouter une dépendance : `uv add <paquet>` (ou `uv add --dev <paquet>`), le fichier `uv.lock` est mis à jour.

```bash
cd frontend
npm install
npm run dev                       # http://localhost:5173 (proxy /api → :8000)
```

Compte de démonstration : **demo@agritrack.fr / Demo2026!** (propriétaire) et operateur@agritrack.fr (opérateur,
même mot de passe). `python manage.py seed_demo --reset` régénère les données.

Documentation interactive de l’API : http://localhost:8000/api/docs/

## Assistant IA (optionnel)

L’assistant de configuration utilise Claude (Anthropic). Il est désactivé tant qu’aucune clé n’est fournie.

1. Créez une clé API sur https://platform.claude.com (usage facturé par Anthropic).
2. Copiez `backend/.env.example` en `backend/.env` et renseignez `ANTHROPIC_API_KEY=…`.
3. Redémarrez le backend : le bouton « Assistant IA » devient actif (Lots, Bâtiments, démarrage, palette ⌘K).

La description saisie est envoyée à Claude ; la proposition est validée par le serveur puis créée seulement après
confirmation. Réservé aux propriétaires et gestionnaires, limité à 30 demandes par heure et par utilisateur.

## Production (Docker)

```bash
DJANGO_SECRET_KEY=$(openssl rand -hex 32) POSTGRES_PASSWORD=$(openssl rand -hex 16) docker compose up -d --build
docker compose exec backend python manage.py createsuperuser
docker compose exec backend python manage.py seed_demo   # optionnel : données de démo
```

L’application est servie sur http://localhost:8080 (Nginx sert le frontend et relaie `/api` vers Gunicorn).
Variables du backend : voir `backend/.env.example` (`DATABASE_URL`, `DJANGO_ALLOWED_HOSTS`, `CORS_ALLOWED_ORIGINS`…).

## Qualité

```bash
cd backend && uv run ruff check . && uv run pytest              # 24 tests : droits, stocks, KPI, exports, nb de requêtes…
cd frontend && npm run lint && npm test && npm run build
```

La CI GitHub Actions exécute ces vérifications puis construit les images Docker.

## Indicateurs calculés

- **Mortalité** : pertes / effectif initial (lot) ou / effectif exposé (période).
- **GMQ** : (dernier poids − poids d’entrée) / jours, en g/j.
- **IC** : aliment distribué / gain de biomasse (poids × effectif présent − poids initial × effectif initial).
- **Taux de ponte** : œufs / animaux-jours présents.
- **Marge du lot** : recettes imputées − charges imputées − consommations de stock valorisées au coût moyen.
