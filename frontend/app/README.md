# AeroPulse — site 3D (Three.js)

Site en anglais, superposé à un avion de ligne modélisé en Three.js. Changer de page fait voler la caméra vers l'endroit de l'avion associé à la page. Tous les chiffres viennent de nos données réelles et du vrai modèle (`clf-f25ebbd328c5`), exportés en JSON, sans AWS.

| Page | Lieu dans l'avion | Contenu |
|---|---|---|
| **Home** | Tarmac | « Will your flight leave on time? », une phrase, des boutons vers les pages |
| **My flight** | Porte d'embarquement (haut de l'escalier) | Recherche d'un vol dans le tableau des départs de l'aéroport choisi (numéro de vol, compagnie ou destination) → carte d'embarquement : risque estimé à T-2h, trois raisons, météo utilisée ; le résultat réel reste replié sous « What happened » |
| **Airports** | Cabine centrale | Choix de JFK, Newark ou LaGuardia → tableau de bord (vols, % de retards de plus de 15 min, retard moyen, annulations, taux par heure, par compagnie, destinations les plus en retard, filtre par mois) → une compagnie et ses vols les plus en retard → fiche d'un vol |
| **Departures** | Cockpit | Tableau des départs d'une vraie journée de nos données (jeudi 17 avril 2025) avec le risque du modèle (Low / Medium / High). Une horloge fait défiler la journée : le risque d'un vol apparaît **2 h avant son départ** (T-2h), le résultat réel une fois le vol **réellement parti** (heure programmée + retard). L'écran central du cockpit affiche le vol choisi |
| **Assistant** | Office avant | Questions suggérées, origine de chaque réponse (📊 données / 📄 documents), chiffres vérifiés. Avec une clé d'API : `POST /v1/chat`. Sans clé : réponses préparées par l'export pour les trois questions suggérées, aucune autre réponse inventée |
| ⚙ / ⓘ | — | Clé d'API, adresse de l'API, mouvement réduit, 3D désactivable ; « About » : période des données, bandes de risque et leur vérification |

La période des données n'apparaît que dans ⓘ About. Le site n'emploie ni « live » ni « real-time » (contrôlé à chaque vérification visuelle).

**Fiche d'un vol** (panneau latéral, ou feuille en bas sur mobile) : résultat réel, risque estimé à T-2h en mots et en %, jauge, trois raisons ↑/↓ (SHAP en phrases simples), météo utilisée et la mention « Reasons show what influenced the model, not the official cause. »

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
npm test           # 61 tests (Vitest)
npm run build      # vérifie les types puis produit dist/
```

**Windows et VS Code** : si `npm test` échoue avec `Cannot read properties of undefined (reading 'config')`, le terminal a ouvert le dossier avec une lettre de lecteur en minuscule (`c:\`) ; Vitest charge alors son module deux fois. Ouvrir le terminal dans `C:\Users\…\frontend\app` (majuscule) règle le problème.

## Données et licence (option a)

- `npm run dev` et `npm run preview` servent `data/site/*.json` sous `/site-data/` par un middleware ([vite.config.ts](vite.config.ts)), avec une **liste blanche** de noms de fichiers (aucun chemin arbitraire).
- Les fichiers vol par vol (`flights-*.json`, `departures-*.json`) ne sont **jamais** copiés dans `dist/`, `public/` ni le bucket du site : le build ne contient aucune donnée (vérifié).
- **Pas encore fait** : servir ces fichiers derrière la clé d'API une fois déployés. Le chargeur ([src/data/site.ts](src/data/site.ts)) envoie déjà la clé en en-tête `x-api-key` quand elle est saisie ; la route côté AWS reste à construire.

La clé d'API se saisit dans ⚙ : elle reste dans l'onglet (`sessionStorage`), part dans l'en-tête `x-api-key`, n'est jamais placée dans une URL ni journalisée. En développement, `AEROPULSE_API_PROXY=https://<api>` dans `.env.local` (non versionné) relaie `/v1/*` vers une API déployée.

## Architecture

```
src/
  main.ts          démarrage, routeur par ancre (#/airports/JFK?month=…), scène, paramètres
  router.ts        routes et paramètres validés par listes blanches (module pur)
  config.ts        constantes d'affichage (bandes de risque de repli, horizon T-2h, délais)
  app.ts           contexte partagé par les pages
  data/            chargeur des fichiers exportés, types, logique de l'horloge des départs
  pages/           my-flight, airports, departures, assistant
  api/             client de /v1/chat, réglages, erreurs
  scene/           avion procédural (extérieur, cabine, cockpit et son écran), décor
  tour/            arrêts de la caméra par page, trajectoire (arrêts adoucis, vols en spline)
  ui/              graphiques, fiche d'un vol, panneau latéral, boîte de dialogue ⚙
tests/             routes, horloge et règle T-2h, recherche d'un vol, formats, chargeur, client, réglages, trajectoire
```

Le nez (4,5 m, poste de pilotage reculé de 1,4 m pour y tenir) a le profil d'un avion de ligne : vu de côté, le dessus descend par une courbe raide là où se trouvent les vitres du poste de pilotage, puis le radôme file presque à l'horizontale jusqu'à une pointe basse (2,5 m), le dessous restant plat au niveau des moteurs ; vu de dessus, une ogive régulière qui devient ronde vers la pointe. Les sections sont des ellipses (`noseSection` dans `scene/dimensions.ts`), ce qui garde la pleine largeur pour la planche de bord ; le poste de pilotage, le plancher et les vitres suivent ce profil. Le pare-brise est formé de six vitres (avant, angle, latérale de chaque côté) posées sur la surface du nez à hauteur des yeux des pilotes, avec des montants verticaux vus du siège ; il était auparavant placé au sommet du nez, donc au plafond vu du cockpit.

## Accessibilité et robustesse

Navigation au clavier (graphiques focalisables avec infobulle, lignes des tableaux activables), focus sur le titre à chaque page, Échap ferme la fiche d'un vol, `prefers-reduced-motion` respecté (pas de vol de caméra), repli sans WebGL 2 (toutes les pages fonctionnent), mise en page mobile contrôlée à 390 × 844 (navigation en bas, vue 3D visible au-dessus des panneaux), Three.js chargé à part (40 Ko pour le site, 604 Ko pour la scène).

## Écarts à signaler

- **D-04 prévoyait React + Vite** ; ce site utilise Vite + TypeScript sans framework autour de Three.js. À arbitrer : garder ce choix (et mettre à jour D-04) ou porter les pages en React.
- **Departures est au cockpit** (son écran affiche le vol choisi), et non devant un tableau à la porte d'embarquement.
- **Pas de colonne Gate** : les données ne contiennent pas de numéro de porte.
- **Non vérifié** : le fonctionnement contre l'API réellement déployée (rien n'est déployé) et l'assistant avec un vrai modèle Bedrock (non choisi, ADR-0012).
