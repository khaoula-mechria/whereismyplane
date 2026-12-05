# ADR-0012 — Choix du modèle Amazon Bedrock

- **Statut** : **Acceptée le 2026-12-05** : **Amazon Nova Pro** par le profil d'inférence `eu.amazon.nova-pro-v1:0`. Le propriétaire a délégué le choix (« le modèle le plus adapté parmi ceux accessibles ») ; la vérification est ci-dessous.
- **Date** : 2026-11-05 (contexte), 2026-12-05 (décision)

## Contexte

L'assistant exige un modèle qui supporte le Tool Calling, répond correctement en français, et dont le coût tient dans le budget de 100 USD/mois. La région est `us-east-1` ([ADR-0011](0011-region-budget-cost-guardrails.md)). La liste des modèles disponibles, leurs tarifs et leurs fonctionnalités ne sont pas connus de ce dossier et ne doivent pas être supposés.

## Travail de vérification requis (T8.1)

| Critère | Comment vérifier |
|---|---|
| Disponibilité dans `us-east-1` (et nécessité d'activer l'accès) | Console Bedrock / documentation actuelle |
| Support du Tool Calling avec l'API utilisée (API Converse) | Documentation des fonctionnalités par modèle |
| Qualité en français et fiabilité d'usage des outils | Jeu d'évaluation du projet (T8.7) sur 2–3 candidats |
| Coût par jeton (entrée/sortie) et estimation mensuelle | Page tarifaire + [cost-estimate.md](../../04-quality/cost-estimate.md) |
| Quotas et limites de débit | Console Service Quotas |
| Latence | Mesure sur le jeu d'évaluation |
| Fonctionnalités RAG (Knowledge Bases, modèles d'embedding, magasins vectoriels disponibles dans la région) | Documentation ; nécessaire seulement si RAG retenu (D-15) |

## Vérification (2026-12-05, compte 176713589799, `eu-north-1`)

1. **Disponibilité** (`list-foundation-models`, `list-inference-profiles`) : Claude, Amazon Nova, Mistral, Llama et d'autres familles sont proposés en `eu-north-1` par des profils `eu.` (données dans l'UE) ou `global.`.
2. **Accès réel** (appel Converse) :
   - **Claude Haiku 5.5** est refusé (« not available for this account »).
   - **Claude Haiku 4.5 et Sonnet 4.6** répondent à un appel minimal, mais refusent les appels de l'assistant : « Model use case details have not been submitted », il faut d'abord déposer le formulaire Anthropic.
   - **Amazon Nova** (Micro, Lite, 2 Lite, Pro) est accessible.
3. **Banc d'évaluation** : l'orchestrateur réel, avec les 7 outils et les données locales, sur 8 questions en anglais et en français. Elles couvrent des statistiques, une comparaison, une prédiction avec explication, la documentation, une demande de SQL et un vol futur.

| Modèle | Réponses sourcées (`grounded`) | Justesse | Latence moyenne | Jetons d'entrée / sortie moyens |
|---|---|---|---|---|
| **Nova Pro** (`eu.amazon.nova-pro-v1:0`) | **8/8** | JetBlue 30,20 % à JFK et LaGuardia 18,40 % (identiques au site) ; B6 2839 à 38,58 % (identique) ; refuse le SQL ; demande les précisions pour un vol futur | 3,5 s (max 6,6 s) | 3 395 / 164 |
| Nova 2 Lite (`eu.amazon.nova-2-lite-v1:0`) | 5/8 | **Faux** : « Delta a le plus de retards à JFK » ; 3 réponses retenues par le garde-fou des chiffres | 3,6 s | 3 649 / 160 |
| Claude Haiku 4.5, Sonnet 4.6 | — | non évalués (accès bloqué, voir point 2) | — | — |

4. **Coût** : 0,87 USD par million de jetons en entrée et 3,48 USD par million en sortie, soit environ 0,0035 USD par question ([cost-estimate.md](../../04-quality/cost-estimate.md) §12).

## Décision

1. Modèle de l'assistant : **Amazon Nova Pro**, via le profil d'inférence géographique **`eu.amazon.nova-pro-v1:0`**. Les requêtes restent dans les régions de l'UE.
2. Le modèle reste un **paramètre de déploiement** (`-c bedrock_model_id=…`, ou `deploy.ps1 -BedrockModelId …`), pas une constante du code. Le droit `bedrock:InvokeModel` porte sur ce profil et sur le modèle sous-jacent seulement.
3. **Corrections apportées pour ce modèle** :
   - Nova place parfois son raisonnement entre `<thinking>…</thinking>`. L'orchestrateur retire ces blocs **avant** le contrôle des chiffres ; une réponse vide devient un message neutre.
   - Le prompt demande désormais de répondre **dans la langue du message**, et non plus toujours en français, puisque le site est en anglais (U-09).
4. **Évolution possible** : Claude Haiku 4.5, réputé plus fiable avec les outils, à prix comparable. Il faut d'abord que le propriétaire dépose le formulaire de cas d'usage Anthropic, puis repasser le banc et changer `-BedrockModelId`.

## Limites connues

- Le banc ne compte que 8 questions. Le jeu d'évaluation complet (au moins 20 questions étiquetées, IR-04, AC-14, AC-16) reste à écrire.
- « Why are evening flights more delayed? » : les outils ne donnent pas les retards par heure. L'assistant le dit honnêtement, au lieu de répondre comme le fait la réponse préparée du site.
- Nova Pro a parfois répondu en français à une question en anglais (1 cas sur 8 après correction).

## Conséquences

- La tâche T8.1 est un prérequis des tâches T8.5 à T8.8. Les outils (T8.2, T8.3) restent indépendants de Bedrock et peuvent avancer.
- Les estimations de coût Bedrock restent « à faire » jusqu'au choix.
