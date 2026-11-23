# frontend

- [test-console/](test-console/) : **console de test statique** (HTML/JS sans dépendance), déployée par `AeroPulse-Frontend` (S3 privé + CloudFront, même origine que `/v1/*`, CSP stricte). Santé, listes autorisées, prédiction (rejeu et saisie manuelle), statistiques. La clé d'API est saisie par l'utilisateur, jamais intégrée à la page.
- [app/](app/README.md) : **site 3D en anglais** (Vite + TypeScript + Three.js) : pages Home, Airports, Departures et Assistant ; changer de page fait voler la caméra dans l'avion. Chiffres réels exportés par `scripts/export_site_data.py`, jamais copiés dans le build. Écart à arbitrer : D-04 prévoyait React.
