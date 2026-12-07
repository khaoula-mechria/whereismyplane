# AeroPulse — site 3D (Three.js)

Site en anglais, superposé à un avion de ligne modélisé en Three.js. Changer de page fait voler la caméra vers l'endroit de l'avion associé à la page. Tous les chiffres viennent de nos données réelles et du vrai modèle (`clf-3345b8581f96`, horizon T-1h, entraîné sur SageMaker le 2026-12-07 ; `clf-f25ebbd328c5` à T-2h auparavant), exportés en JSON. **Déployé** (ADR-0022) : servi par CloudFront à la racine, données lues par `GET /v1/site/{file}` derrière la clé, et chaque fiche de vol peut faire **recalculer son risque en direct** par l'API (`POST /v1/predict`).

| Page | Lieu dans l'avion | Contenu |
|---|---|---|
| **Home** | Tarmac | « Will your flight leave on time? », une phrase, des boutons vers les pages |
| **My flight** | Porte d'embarquement (haut de l'escalier) | Recherche d'un vol dans le tableau des départs de l'aéroport choisi (numéro de vol, compagnie ou destination) → carte d'embarquement : risque estimé à T-1h, trois raisons, météo utilisée ; le résultat réel reste replié sous « What happened » |
| **Airports** | Cabine centrale | Choix de JFK, Newark ou LaGuardia → tableau de bord (vols, % de retards de plus de 15 min, retard moyen, annulations, taux par heure, par compagnie, destinations les plus en retard, filtre par mois) → une compagnie et ses vols les plus en retard → fiche d'un vol |
| **Departures** | Cockpit | Tableau des départs d'une vraie journée de nos données (jeudi 17 avril 2025) avec le risque du modèle (Low / Medium / High). Une horloge fait défiler la journée : le risque d'un vol apparaît **1 h avant son départ** (T-1h, ADR-0023), le résultat réel une fois le vol **réellement parti** (heure programmée + retard). L'écran central du cockpit affiche le vol choisi |
| **Assistant** | Office avant | Questions suggérées, origine de chaque réponse (📊 données / 📄 documents), chiffres vérifiés. Avec une clé d'API : `POST /v1/chat`. Sans clé : réponses préparées par l'export pour les trois questions suggérées, aucune autre réponse inventée |
| ⚙ / ⓘ | — | Clé d'API, adresse de l'API, mouvement réduit, 3D désactivable ; « About » : période des données, bandes de risque et leur vérification |

La période des données n'apparaît que dans ⓘ About. Le site n'emploie ni « live » ni « real-time » (contrôlé à chaque vérification visuelle).

**Fiche d'un vol** (panneau latéral, ou feuille en bas sur mobile) : résultat réel, risque estimé à T-1h en mots et en %, jauge, trois raisons ↑/↓ (SHAP en phrases simples), météo utilisée et la mention « Reasons show what influenced the model, not the official cause. »

**Bandes de risque** : Low < 20 % (seuil de décision du modèle), Medium de 20 à 40 %, High ≥ 40 %. Vérifiées sur la validation : 12 %, 29 % et 51 % des vols de chaque bande sont réellement partis en retard (`about.json`).

## Lancer

Node ≥ 22.12. Les données s'exportent une fois depuis la racine du dépôt (environ 4 Mo dans `data/site/`, non versionné) :

```powershell
uv run python scripts/export_site_data.py
```

Puis, depuis `frontend/app` :

```powershell
npm install
npm run dev        # http://localhost:5173
npm test           # 70 tests (Vitest)
npm run build      # vérifie les types puis produit dist/
```

**Windows et VS Code** : si `npm test` échoue avec `Cannot read properties of undefined (reading 'config')`, le terminal a ouvert le dossier avec une lettre de lecteur en minuscule (`c:\`) ; Vitest charge alors son module deux fois. Ouvrir le terminal dans `C:\Users\…\frontend\app` (majuscule) règle le problème.

## Données et licence (option a)

- `npm run dev` et `npm run preview` servent `data/site/*.json` sous `/site-data/` par un middleware ([vite.config.ts](vite.config.ts)), avec une **liste blanche** de noms de fichiers (aucun chemin arbitraire).
- Les fichiers vol par vol (`flights-*.json`, `departures-*.json`) ne sont **jamais** copiés dans `dist/`, `public/` ni le bucket du site : le build ne contient aucune donnée (vérifié).
- **Déployé** : le build lit `v1/site/<fichier>` (constante `__SITE_DATA_BASE__` de `vite.config.ts`). La route `GET /v1/site/{file}` (Lambda des statistiques, même liste blanche, préfixe privé `site/` du bucket de données) exige la clé. Les fichiers sont déposés par `aeropulse_aws.py upload-site-data`.

La clé d'API se saisit dans ⚙ : elle reste dans l'onglet (`sessionStorage`) et part dans l'en-tête `x-api-key` ; elle n'est jamais journalisée. **Lien de démo** (seule exception à « jamais dans une URL », ADR-0022) : `https://<site>/#key=<clé>`, affiché par `aeropulse_aws.py demo-link`. Le site lit la clé dans l'ancre, qui n'est jamais envoyée au serveur, puis remplace aussitôt l'ancre par `#/home`. En développement, `AEROPULSE_API_PROXY=https://<api>` dans `.env.local` (non versionné) relaie `/v1/*` vers une API déployée.

**Live check** (fiche d'un vol, bouton *Recompute with the API*) : `POST /v1/predict` en mode rejeu, avec l'identifiant du vol exporté. Le site affiche la probabilité recalculée par la Lambda, la version du modèle et la durée, puis dit si elle concorde avec le chiffre exporté (tolérance de 0,001) ; le chiffre exporté n'est jamais remplacé. **Assistant** : si `/v1/chat` n'est pas déployé (403 « Missing Authentication Token »), le site le dit et propose les réponses préparées.

## Architecture

```
src/
  main.ts          démarrage, routeur par ancre (#/airports/JFK?month=…), scène, paramètres
  router.ts        routes et paramètres validés par listes blanches (module pur)
  config.ts        constantes d'affichage (bandes de risque de repli, horizon T-1h, délais)
  app.ts           contexte partagé par les pages
  data/            chargeur des fichiers exportés, types, logique de l'horloge des départs
  pages/           my-flight, airports, departures, assistant
  api/             client de /v1/chat, réglages, erreurs
  scene/           avion procédural (extérieur, cabine, cockpit et son écran), décor
  tour/            arrêts de la caméra par page, trajectoire (arrêts adoucis, vols en spline)
  ui/              graphiques, fiche d'un vol, panneau latéral, boîte de dialogue ⚙
tests/             routes, horloge et règle T-1h, recherche d'un vol, formats, chargeur, client, réglages, trajectoire
```

Le nez (4,5 m, poste de pilotage reculé de 1,4 m pour y tenir) a le profil d'un avion de ligne : vu de côté, le dessus descend par une courbe raide là où se trouvent les vitres du poste de pilotage, puis le radôme file presque à l'horizontale jusqu'à une pointe basse (2,5 m), le dessous restant plat au niveau des moteurs ; vu de dessus, une ogive régulière qui devient ronde vers la pointe. Les sections sont des ellipses (`noseSection` dans `scene/dimensions.ts`), ce qui garde la pleine largeur pour la planche de bord ; le poste de pilotage, le plancher et les vitres suivent ce profil. Le pare-brise est formé de six vitres (avant, angle, latérale de chaque côté) posées sur la surface du nez à hauteur des yeux des pilotes, avec des montants verticaux vus du siège ; il était auparavant placé au sommet du nez, donc au plafond vu du cockpit.

## Accessibilité et robustesse

Navigation au clavier (graphiques focalisables avec infobulle, lignes des tableaux activables), focus sur le titre à chaque page, Échap ferme la fiche d'un vol, `prefers-reduced-motion` respecté (pas de vol de caméra), repli sans WebGL 2 (toutes les pages fonctionnent), mise en page mobile contrôlée à 390 × 844 (navigation en bas, vue 3D visible au-dessus des panneaux), Three.js chargé à part (40 Ko pour le site, 604 Ko pour la scène).

## Écarts à signaler

- **D-04 modifiée** (ADR-0022, 2026-12-05) : le site reste en Vite + TypeScript sans framework autour de Three.js, sans React.
- **Departures est au cockpit** (son écran affiche le vol choisi), et non devant un tableau à la porte d'embarquement.
- **Pas de colonne Gate** : les données ne contiennent pas de numéro de porte.
- **Vérifié le 2026-12-05** : le build sous la CSP de CloudFront, dans un Chrome sans interface (aucune violation, scène WebGL affichée). **Non vérifié** : l'assistant avec un vrai modèle Bedrock (non choisi, ADR-0012).
