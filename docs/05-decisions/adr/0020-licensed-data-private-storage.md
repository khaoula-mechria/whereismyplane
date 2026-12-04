# ADR-0020 — Données Mostly Right : bucket S3 privé autorisé, fichiers vol par vol jamais publics

- **Statut** : **Acceptée le 2026-11-25** (décision du propriétaire)
- **Date** : 2026-11-25
- **Décision** : D-24
- **S'appuie sur** : [ADR-0010](0010-dataset-nyc-2023-2025.md), [ADR-0016](0016-dataset-acquisition-strategy.md) (amendement du 2026-11-13), [ADR-0018](0018-aws-test-deployment-architecture.md), [dataset-card.md](../../dataset-card.md) §1

## Contexte

- La table Mostly Right `nyc_flight_delays_ml` a un champ `license` à `null`. Le texte de l'éditeur parle de « government-data public-domain assertions » : la licence formelle n'est pas établie, et le dépôt applique la règle « usage, pas de redistribution ».
- Le déploiement de test (ADR-0018, acceptée) copie ces données dans le bucket de données du compte. Les données brutes (`raw/`) servent à l'étape `Prepare`, le Parquet préparé (`processed/flights/`) sert à `/v1/stats`, et le bundle du modèle va sous `releases/`.
- Le site 3D lit des fichiers vol par vol exportés dans `data/site/` (`flights-*.json`, `departures-*.json`, non versionnés). Le 2026-11-23, le propriétaire a choisi l'option a : ces fichiers ne sont jamais copiés dans `dist/`.

## Décision

1. **Dépôt autorisé dans le bucket de données privé** du compte AWS du projet. C'est un usage pour traiter les données et servir l'API, pas une redistribution. Le propriétaire accepte le risque résiduel lié à la licence non établie.
2. **Aucun fichier vol par vol dans un emplacement public** : ni `dist/`, ni `public/`, ni le bucket du site, ni le dépôt Git.
   - En développement, le site les lit par le middleware Vite, qui n'accepte que les noms de fichiers d'une liste blanche.
   - Une fois le site déployé, ils seront servis derrière la clé d'API, par une route qui reste à construire.

## Mise en œuvre vérifiée

- Bucket de données ([data_stack.py](../../../infra/stacks/data_stack.py)) : `BlockPublicAccess.BLOCK_ALL`, chiffrement S3, TLS obligatoire. Aucune politique publique.
- Build du site : ne contient aucune donnée, vérifié le 2026-11-23 ([frontend/app/README.md](../../../frontend/app/README.md)).

## Alternatives écartées

| Alternative | Raison |
|---|---|
| Attendre la réponse de l'éditeur avant tout dépôt sur AWS | Bloque le déploiement de test, alors que les données restent privées |
| Ne déposer que des agrégats | `Prepare` et `/v1/stats` ont besoin des lignes de vols |
| Publier les fichiers du site avec le build | Ce serait une redistribution |

## Conséquences

- (+) Le déploiement de test peut avoir lieu sans attendre l'éditeur.
- (−) Risque résiduel : si l'éditeur restreint l'usage, il faut supprimer les données du bucket (`destroy.ps1` vide et supprime les buckets) et revoir l'export du site.
- À revoir en cas de réponse de l'éditeur, ou avant toute mise en ligne publique du site 3D.
