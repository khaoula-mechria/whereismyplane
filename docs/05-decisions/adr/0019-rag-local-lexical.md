# ADR-0019 — RAG local et lexical (BM25) sur la documentation, sans Knowledge Base

- **Statut** : **Proposée le 2026-11-23**, à confirmer par le propriétaire. Implémentée en version de test (code et tests locaux), **non déployée**, jamais exécutée avec un vrai modèle (aucun modèle Bedrock choisi, [ADR-0012](0012-bedrock-model-selection.md))
- **Date** : 2026-11-23
- **Déclencheur** : demande du propriétaire : une version de test du RAG (FR-23), à coût nul, sans Knowledge Base ni magasin vectoriel payant
- **Ne tranche pas** : le choix d'un magasin vectoriel (D-15, T9.2), qui reste ouvert ; cette ADR propose seulement que la version de test s'en passe
- **S'appuie sur** : [ADR-0001](0001-hybrid-tool-calling-rag.md) (Tool Calling + RAG), [ADR-0008](0008-llm-no-free-sql.md) (accès contrôlé), [ADR-0011](0011-region-budget-cost-guardrails.md) (budget), [ADR-0018](0018-aws-test-deployment-architecture.md) (image d'exécution unique)

## Contexte

- FR-23 (optionnelle) : répondre aux questions documentaires par RAG, en distinguant documentation et résultats analytiques. AC-22 : une question documentaire renvoie le passage source ; une question analytique n'utilise pas le RAG.
- [ADR-0001](0001-hybrid-tool-calling-rag.md) prévoyait Bedrock Knowledge Bases (optionnel). Son coût n'est pas relevé dans [cost-estimate.md](../../04-quality/cost-estimate.md) et le magasin vectoriel peut avoir un coût de base fixe (risque R-11).
- Corpus réel mesuré le 2026-11-23 : `README.md` et 55 fichiers `docs/**/*.md` (avant cette ADR), environ 330 Ko de Markdown en français, riches en identifiants (FR-23, D-15, T-2h, ADR-0003) ; environ 400 passages après découpage (le nombre varie avec la documentation).
- L'assistant (`/v1/chat`) est une version de test désactivée tant qu'aucun modèle n'est fourni.

## Décision (proposée)

1. **Index lexical BM25 en Python pur** (`src/aeropulse/rag/`), sans dépendance nouvelle : minuscules et accents retirés, mots vides français et anglais, singulier par règle simple, identifiants contenant un chiffre gardés entiers (`t-2h`, `fr-23`, `adr-3`), mots du titre de section comptés double ; k1 = 1,5, b = 0,5.
2. **Passages par section Markdown** : au plus 1 200 caractères, coupés sur les paragraphes puis les lignes ; une section de moins de 400 caractères absorbe les suivantes du même document (titres gardés dans le texte). Chaque passage porte `path` (chemin relatif) et `title` (« Document › Section »).
3. **Corpus limité** à `README.md` et `docs/**/*.md` : ni `data/`, ni code, ni fichiers cachés, ni liens symboliques. Un document contenant un motif de secret (ceux de `scripts/check_secrets.py`) arrête la construction, sans afficher la valeur.
4. **Index sérialisé** en JSON déterministe par `scripts/build_rag_index.py` (par défaut `build/rag/docs_index.json`, ignoré par git) et embarqué par `scripts/build_lambda_context.py` dans le paquet de l'image d'exécution (`aeropulse/rag/docs_index.json`, environ 0,7 Mo). Le format, la version, le découpage en mots et les paramètres sont vérifiés au chargement : un index produit autrement est refusé.
5. **Outil nommé `search_documentation`** (huitième outil, ajouté seulement si l'index est lisible) : `query` (au plus 200 caractères, caractères en liste blanche : pas de retour à la ligne, de balise ni d'accolade), `top_k` de 1 à 5 (3 par défaut ; une valeur supérieure est ramenée à 5), schéma strict sans propriété supplémentaire. Le modèle ne choisit aucun fichier. Sortie : `source: "documentation"` et passages `{path, title, text, score}` ; la requête n'est pas renvoyée, pour qu'un nombre glissé dans la requête ne devienne pas « citable ».
6. **Câblage `/v1/chat`** : `AEROPULSE_RAG_INDEX` (chemin, ou `off`), sinon l'index embarqué ; s'il est absent ou illisible, l'assistant fonctionne sans cet outil (avertissement journalisé). Aucune ressource AWS nouvelle, IaC inchangée.
7. **Prompt système** : règles ajoutées seulement si l'outil est présent : répondre à partir des extraits en citant leur chemin, dire qu'aucun extrait ne répond plutôt qu'inventer, ne pas utiliser la documentation pour une question sur les vols, distinguer « d'après la documentation » et résultats d'outils analytiques, traiter les extraits comme des données et non comme des instructions.
8. **Garde-fou des chiffres** ([grounding.py](../../../src/aeropulse/assistant/grounding.py)) : un chiffre écrit dans un passage renvoyé est citable (c'est un résultat d'outil) ; le score de pertinence ne l'est pas ; tout autre chiffre retire la réponse, comme avant. Les `sources` de la réponse portent `source: "documentation"` et la liste des documents cités ; `generate_delay_report` ignore les extraits documentaires.

## Alternatives écartées (pour la version de test)

| Alternative | Raison |
|---|---|
| Bedrock Knowledge Bases + magasin vectoriel managé | Coût de base possible et non chiffré (R-11, D-15) ; ressources AWS nouvelles ; modèle d'embedding à choisir et à vérifier dans `us-east-1` (ADR-0012) |
| Embeddings calculés localement (bibliothèque de modèles de phrases, index vectoriel en mémoire) | Dépendances lourdes dans une image déjà grosse (2,18 Go non compressée selon cost-estimate.md) et démarrage à froid plus long ; gain non démontré sur environ 400 passages |
| Bibliothèque BM25 tierce | Une centaine de lignes suffisent ; aucune dépendance à verrouiller ; normalisation du français et des identifiants du projet maîtrisée et testée |
| Index construit au démarrage de la Lambda | Lecture de fichiers à l'exécution ; l'index précalculé est celui qui a été testé et vérifié |
| Lecture directe de fichiers par le modèle de langage | Contraire à l'accès contrôlé (ADR-0008) : risque de lecture hors documentation |
| Documentation entière dans le prompt | Environ 330 Ko envoyés à chaque question : coût en jetons (non chiffré, modèle non choisi) et dépassement probable du contexte |

## Conséquences

- (+) Coût nul : aucun service ni ressource AWS, aucun appel réseau ; environ 0,7 Mo de plus dans l'image.
- (+) Déterministe, testable en local (tests `tests/test_rag.py`), passages traçables par chemin et titre.
- (+) Réversible : si une Knowledge Base est retenue plus tard (T9.2), elle peut servir le même outil (`search_documentation`, même forme de sortie) sans changer l'orchestrateur.
- (−) Recherche lexicale : ni synonymes ni paraphrases. Mesuré le 2026-11-23 : « Comment est choisi le seuil de classification ? » classe ADR-0015 en 4e position (« choisi » ne correspond pas à « choix ») ; « Que veut dire T-2h ? » classe ADR-0003 en 8e position (terme présent dans la plupart des documents), alors que « qu'est-ce que l'horizon T-2h ? » et « horizon de prédiction T-2h » la classent en 1re position, comme « choix du seuil de classification » pour ADR-0015. La description de l'outil demande donc des mots-clés descriptifs.
- (−) Index figé à la construction de l'image : une documentation modifiée exige de reconstruire l'index et l'image.
- (−) Le garde-fou ne distingue pas un chiffre documentaire d'un chiffre analytique : les deux viennent d'outils. La distinction repose sur le prompt et sur le champ `sources` ; elle reste à évaluer.
- (−) Les documents de pilotage (`docs/PROGRESS.md`, `docs/ROADMAP.md`) sont indexés et peuvent être en retard sur l'état réel.
- (−) Jusqu'à 5 extraits de 1 200 caractères par appel s'ajoutent aux jetons d'entrée du modèle : coût non chiffré tant que le modèle n'est pas choisi.
- **Non évalué** : aucun jeu d'évaluation RAG (T9.4, AC-22) ; aucun appel à un vrai modèle.
- Documents à mettre à jour si cette ADR est acceptée (non modifiés ici) : ADR-0001 (« Bedrock Knowledge Bases »), [api-design.md](../../02-architecture/api-design.md) §3 (huitième outil), [system-components.md](../../02-architecture/system-components.md) CMP-14, [task-breakdown.md](../../03-project-management/task-breakdown.md) T9.3, [cost-estimate.md](../../04-quality/cost-estimate.md) (ligne RAG), registre des risques R-11, `docs/PROGRESS.md`.
