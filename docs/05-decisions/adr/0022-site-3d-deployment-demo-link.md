# ADR-0022 — Déploiement du site 3D : TypeScript sans framework, données derrière la clé, lien de démo

- **Statut** : **Acceptée le 2026-12-05** (décisions du propriétaire)
- **Date** : 2026-12-05
- **Décisions** : D-04 (**modifiée**), D-05 (précisée), D-24 (mise en œuvre de l'option a)
- **Modifie** : [ADR-0014](0014-development-tooling.md) pour D-04 (React + Vite)
- **S'appuie sur** : [ADR-0018](0018-aws-test-deployment-architecture.md), [ADR-0020](0020-licensed-data-private-storage.md), [ADR-0013](0013-mvp-api-usage-scope.md)

## Contexte

- Le site 3D (`frontend/app`) existe depuis le 2026-11-23. Il est écrit en **Vite + TypeScript + Three.js, sans framework**, alors qu'ADR-0014 prévoyait React + Vite pour D-04. Il compte 5 pages et 61 tests (Vitest) à cette date.
- D-24 (ADR-0020) interdit tout emplacement public pour les fichiers vol par vol (`flights-*.json`, `departures-*.json`, licence non établie). Une fois le site déployé, ils doivent être servis **derrière la clé d'API**.
- Le propriétaire veut une démo de 5 minutes où **ouvrir une URL suffit** pour obtenir le site et un backend qui répond.
- L'assistant `/v1/chat` n'est pas déployé : le modèle Bedrock n'est pas choisi (ADR-0012).

## Décision

1. **D-04 modifiée** : le frontend reste en **Vite + TypeScript sans framework** autour de Three.js. Il n'est pas porté en React. Tous les autres principes de D-04 restent : application statique, S3 + CloudFront, graphiques légers (SVG maison).
2. **Données du site derrière la clé** : la nouvelle route `GET /v1/site/{file}` est servie par la Lambda des statistiques.
   - Elle exige la clé, comme toutes les routes.
   - Elle applique une liste blanche stricte de 10 noms (`aeropulse.api.site_data`, la même que le middleware de `vite.config.ts`).
   - Elle lit le préfixe **privé** `site/` du bucket de données (droit en lecture sur ce seul préfixe).
   - `aeropulse_aws.py upload-site-data` dépose les fichiers.
   - Le bucket du site ne contient que le build, sans aucune donnée (vérifié par un test d'infrastructure).
3. **Lien de démo** : `https://<distribution>/#key=<clé>`, produit par `aeropulse_aws.py demo-link` dans le terminal du propriétaire.
   - Le site lit la clé dans l'**ancre**, qu'un navigateur n'envoie jamais au serveur. Elle n'apparaît donc pas dans les journaux de CloudFront ni d'API Gateway.
   - Il la range dans l'onglet (`sessionStorage`) et **remplace aussitôt l'ancre** par `#/home`.
   - Format accepté : lettres et chiffres, 20 à 128 caractères. Une ancre `#key=` mal formée est effacée aussi.
   - C'est la seule exception à la règle « jamais de clé dans une URL » (D-05 précisée).
4. **Vérification en direct** : la fiche d'un vol propose « Recompute with the API ».
   - Le site appelle `POST /v1/predict` en mode rejeu, avec l'identifiant du vol exporté.
   - Il affiche la probabilité recalculée par la Lambda, la version du modèle et la durée, puis dit si elle concorde avec le chiffre exporté (tolérance de 0,001).
   - Le chiffre exporté n'est jamais remplacé.
5. **Assistant** : sans `/v1/chat` déployé, API Gateway répond 403 « Missing Authentication Token ». Le site traduit cette réponse en « non déployé », et non en « clé refusée ». Il propose alors les réponses préparées aux trois questions suggérées ; aucune autre réponse n'est inventée.
6. **CloudFront** : le site 3D est servi à la racine, la console de test sous `/console/index.html` et `/v1/*` vers API Gateway. La CSP stricte (`script-src 'self'`, sans `unsafe-inline`) est inchangée. Le build a été vérifié sous cette CSP le 2026-12-05 avec un Chrome sans interface : aucune violation, scène WebGL affichée.

## Conséquences

- (+) Ouvrir une seule URL suffit pour la démo, et les données sous licence restent derrière la clé : D-24 est respectée.
- (+) Le backend se voit pendant la démo : données chargées par l'API et risque recalculé par la Lambda.
- (+) Pas de réécriture en React avant la soutenance.
- (−) **Quiconque a le lien a la clé** : accès à l'API dans la limite de 5 requêtes/s et 2 000 requêtes/jour. Ne pas publier le lien, et **changer la clé après la démo** (recréer `AeroPulse-Backend`, ou changer la clé dans API Gateway et la rattacher au plan d'usage).
- (−) La clé peut rester dans l'historique global du navigateur qui a ouvert le lien, comme URL visitée ; `replaceState` ne l'efface que de l'onglet. Utiliser une fenêtre privée pour la démo.
- (−) Écart à D-04 : la documentation qui cite React doit renvoyer ici.

## Alternatives écartées

- **CloudFront ajoute lui-même la clé** (en-tête d'origine) : URL publique sans clé, mais les données vol par vol deviendraient publiques, ce qui contredit D-24.
- **Clé saisie à la main dans ⚙** : aucune exception de sécurité, mais une étape de plus devant le jury. Reste possible : le lien de démo n'est qu'un raccourci.
- **Porter le site en React** : aucun gain fonctionnel pour la démo, travail important.
