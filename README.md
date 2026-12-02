# Uncar

Application SvelteKit d'analyse de traces GPX et d'identification des modes de transport à partir des données GTFS Filbleu et Rémi.

## Fonctionnement

1. La page principale charge une trace GPX et les fichiers GTFS présents dans `static/gtfs/`.
2. Les parseurs préparent les points GPS, les arrêts et les tracés de transport.
3. Un Web Worker calcule les métriques, rapproche la trace des données GTFS, classe les points et construit des segments.
4. Les résultats sont affichés dans l'interface.

```text
Trace GPX ──> parseur GPX ──┐
                            ├──> Web Worker ──> segments et statistiques ──> interface
Fichiers GTFS ──> parseur ──┘
```

## Structure principale

```text
src/
├── routes/       # Pages et navigation SvelteKit
├── lib/
│   ├── algorithm/  # Métriques, classification et rapprochement GTFS
│   ├── parsers/    # Lecture des données GPX et GTFS
│   ├── workers/    # Traitement GPX en arrière-plan
│   ├── components/ # Composants d'interface réutilisables
│   └── types/      # Types TypeScript
└── app.css

static/
└── gtfs/           # Données GTFS Filbleu et Rémi
```

## Démarrage local

1. Installer les dépendances :

   ```sh
   bun install
   ```

2. Créer ou compléter `.env` à partir de `.env.example`. Renseigner notamment `DATABASE_URL`, `BETTER_AUTH_URL` (`http://localhost:5173`) et `UPLOAD_DIR` (par défaut `./storage/gpx`). Générer une valeur pour `BETTER_AUTH_SECRET` avec :

   ```sh
   openssl rand -base64 32
   ```

   Ne pas remplacer un `.env` existant : conserver ses valeurs et compléter seulement celles qui manquent.

3. Démarrer PostgreSQL :

   ```sh
   docker compose up -d postgres
   ```

4. Créer ou mettre à jour les tables à partir du schéma Drizzle :

   ```sh
   bun run db:push
   ```

5. Lancer l'application :

   ```sh
   bun run dev
   ```

   Ouvrir ensuite `http://localhost:5173`.

## Commandes utiles

- `bun run check` : vérifier les types et les composants Svelte.
- `bun run build` : construire l'application.
- `bun test test/laboratory.test.ts` : vérifier la génération des fichiers du laboratoire.
- `bunx drizzle-kit studio` : ouvrir Drizzle Studio pour consulter la base PostgreSQL. Lancer cette commande dans un autre terminal après avoir configuré `.env` et démarré PostgreSQL.

Les comptes peuvent déposer leurs fichiers GPX dans le laboratoire. Les fichiers sont stockés sous `UPLOAD_DIR` (par défaut `./storage/gpx`) et supprimés avec le compte. Le consentement RGPD est demandé à l'inscription. Better Auth génère des UUID pour les nouveaux identifiants ; ceux des comptes existants ne sont pas modifiés.

Chaque dépôt conserve le GPX original et génère un GPX corrigé (une piste par segment) ainsi qu'un GeoJSON dans le dossier privé du participant. Le GPX corrigé est reconstruit à partir des points et horodatages analysés ; le GPX original reste conservé séparément. Le classeur partagé `laboratory/Deplacements_EMC2.xlsx` est régénéré sur le serveur à partir des dépôts, avec une ligne par segment et les 12 colonnes du modèle. Il n'est pas exposé au téléchargement des participants. Les dates et heures du classeur sont exprimées en heure locale `Europe/Paris`. La suppression d'un compte retire aussi ses fichiers et ses lignes du classeur.

Après l'ajout ou la modification des colonnes de la table des dépôts, appliquer le schéma à la base locale avant de relancer l'application :

```sh
bun run db:push
```

Dans l'interface, « Annuler la dernière modification » restaure le mode, la fusion ou la suppression précédente. « Annuler le fichier » abandonne l'analyse courante et efface les résultats locaux sans envoyer le trajet.
