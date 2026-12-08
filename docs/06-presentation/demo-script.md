# Script de démo — 5 minutes

Démo du site 3D déployé sur AWS (CloudFront + API Gateway + Lambda, `eu-north-1`). Tous les chiffres ci-dessous viennent de l'export réel (`data/site/`) et du rapport de modélisation ; **lire à voix haute le chiffre affiché à l'écran**, pas celui de ce document, si les deux diffèrent.

## Avant la démo

**La veille**

1. Déployer : `.\scripts\aws\deploy.ps1 -BudgetEmail "<adresse>"`. Le test de fumée doit être entièrement **OK**.
2. Confirmer l'abonnement SNS reçu par e-mail.
3. Prendre des captures de chaque page : ce sont elles qui serviront de plan B.

**Une heure avant**

1. Ouvrir une **fenêtre privée** (Ctrl+Maj+N).
2. Dans un terminal : `uv run python scripts/aws/aeropulse_aws.py demo-link`, puis copier le lien affiché dans la fenêtre privée. Ce lien est secret : il contient la clé d'API.
3. Vérifier que la barre d'adresse se termine par `#/home` : la clé a été retirée de l'adresse.

**Cinq minutes avant** (réveiller les Lambdas, dont le premier appel peut prendre 30 s)

1. Lancer `uv run python scripts/aws/aeropulse_aws.py smoke-test`. Si une ligne est en **KO 504**, le relancer : c'est le démarrage à froid.
2. Dans le site, ouvrir *My flight*, chercher `B6 2073`, cliquer sur **Recompute with the API**, puis revenir à *Home*.
3. Écran en 1920 × 1080 au moins, zoom du navigateur à 100 %, notifications coupées.

## Déroulé

| Temps | Écran | Action | À dire |
|---|---|---|---|
| 0:00–0:30 | **Home** (tarmac) | Montrer l'avion ; glisser à la souris pour tourner la vue | « AeroPulse répond à une question : *mon vol partira-t-il avec plus de 15 minutes de retard ?* La réponse est donnée **une heure avant le départ**, avec seulement ce qu'on sait à ce moment-là. Données réelles de JFK, Newark et LaGuardia, 2023 à 2025. » |
| 0:30–1:45 | **My flight** (porte d'embarquement) | Chercher `B6 2073` (JetBlue, JFK → LAX, 17 avril 2025, 08:01) puis ouvrir la carte | « Risque **faible, environ 6 %**. Voici les trois raisons du modèle et la météo qu'il a utilisée. L'une vient du jour même : dans les 6 heures avant l'estimation, les départs JetBlue de JFK partaient en avance. » |
| | | Cliquer sur **Recompute with the API** | « Ce chiffre n'est pas figé dans la page : l'API sur AWS vient de **recalculer** ce vol avec le modèle déployé (version affichée, temps de réponse). Même résultat. » |
| | | Déplier **What happened** | « Le vol est réellement parti à l'heure. » |
| 1:45–3:00 | **Departures** (cockpit) | Onglet JFK, lancer **▶ Play** quelques secondes puis l'arrêter | « Une vraie journée, le jeudi 17 avril 2025. L'horloge avance : le risque d'un vol n'apparaît qu'**une heure avant son départ**, et le résultat réel seulement une fois l'avion parti. C'est la règle T-1h qui empêche toute fuite d'information du futur. » |
| | | Placer l'horloge vers 19:00 ; choisir `B6 2839` (20:00, vers BQN) | « Risque **moyen, environ 32 %**. L'écran du cockpit affiche le vol choisi. Ce vol est réellement parti avec **85 minutes** de retard : un risque moyen n'est pas une certitude, dans un sens comme dans l'autre. » |
| 3:00–4:00 | **Airports** (cabine) | Choisir JFK | « JFK sur toute la période : **317 069 vols, 21 % en retard** de plus de 15 minutes. Les retards montent au fil de la journée, jusqu'à environ **un tiers des vols** le soir. » |
| | | Cliquer sur **JetBlue**, puis sur un vol | « JetBlue est la compagnie la plus en retard à JFK : **30 %** de 97 932 vols. Chaque vol a sa fiche, avec le même bouton de recalcul. » |
| 4:00–4:40 | **Assistant** (office avant) | Taper : *Which airline has the most delays at JFK?* (environ 4 s) | « L'assistant est un LLM, **Amazon Nova Pro** sur Bedrock. Il n'a **aucun accès SQL** : il appelle des outils nommés, ici les statistiques par compagnie, puis cite la source et la période. **JetBlue, environ 30 %** : le même chiffre que le tableau de bord. Toute réponse qui contiendrait un chiffre absent des résultats des outils serait retenue. » |
| 4:40–5:00 | ⓘ **About** | Ouvrir ⓘ | « Les bandes de risque sont vérifiées : sur la validation, **11 %**, **28 %** et **58 %** des vols Low, Medium et High sont réellement partis en retard. C'est un **indicateur de risque**, pas une certitude vol par vol. » |

## Si quelque chose casse

| Symptôme | Réaction immédiate |
|---|---|
| « These figures need an API key » | Le lien de démo n'a pas été utilisé, ou l'onglet a été fermé. Rouvrir le lien `demo-link` dans le même onglet. |
| **Recompute** affiche « took too long » | Démarrage à froid de la Lambda : recliquer. Dire « la fonction se réveille, c'est du serverless ». |
| La vue 3D ne s'affiche pas ou est lente | ⚙ → *Turn off the 3D view* : toutes les pages fonctionnent sans 3D. |
| L'assistant ne répond pas ou dépasse le délai | Cliquer sur une question suggérée : la réponse préparée s'affiche. Dire « l'assistant est limité à 1 requête par seconde ». |
| Le site ne répond pas du tout | **Plan B** : captures de la veille ; ou en local, `npm run dev` dans `frontend/app`. Les données viennent alors de `data/site/`, mais **Recompute** n'est pas disponible. |
| Question sur une autre date ou un vol futur | « Le modèle est évalué sur des données historiques. Ce n'est pas un service en temps réel, et le site ne l'affirme jamais. » |

## Après la démo

- **Changer la clé d'API** : le lien a circulé. Le plus simple est de détruire l'environnement (`destroy.ps1`) s'il n'est plus nécessaire, ou de redéployer `AeroPulse-Backend` avec une nouvelle clé.
- Contrôler les ressources facturables : `uv run python scripts/aws/aeropulse_aws.py check-resources`.

Références : [ADR-0022](../05-decisions/adr/0022-site-3d-deployment-demo-link.md) (lien de démo, données derrière la clé), [frontend/app/README.md](../../frontend/app/README.md), [infra/README.md](../../infra/README.md).
