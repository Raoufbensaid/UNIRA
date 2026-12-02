# Contribuer

Installation : voir [README.md](README.md). Règles de marque, de sécurité et skills : [CLAUDE.md](CLAUDE.md).

## Vérifier un changement

| Commande | Contenu |
| --- | --- |
| `pnpm typecheck` | Types de tous les paquets |
| `pnpm test` | Tests unitaires et tests d'API. Ils utilisent la base `unira_test`, vidée à chaque exécution |
| `pnpm build` | API, worker et web |
| `pnpm test:e2e` | Parcours complet dans un navigateur, avec contrôle d'accessibilité |
| `pnpm --filter @unira/mobile run export` | Bundles iOS et Android |

Les tests de bout en bout exigent l'API, le worker et le web démarrés, `DEMO_CONNECTOR=1` et `SMTP_URL` vide. Pour utiliser Edge déjà installé plutôt que de télécharger Chromium : `E2E_CHANNEL=msedge`.

## Règles

- Toute requête sur du contenu filtre par `organizationId` **et** `userId`. Ajouter un test qui vérifie le refus pour un autre membre.
- Aucun secret dans le web ou le mobile. Aucun jeton ni contenu de message dans les journaux.
- Les réponses des fournisseurs sont non fiables : passer par `packages/integrations/src/core.ts`, valider les URL avant affichage.
- Pas de fausse donnée présentée comme réelle, pas de bouton sans effet. Un service non configuré s'affiche comme tel.
- Modifier le schéma : éditer `schema.prisma`, puis `pnpm db:migrate`. Ne jamais modifier une migration déjà appliquée.
- Tenir à jour `CHANGELOG.md` et `docs/DEVELOPMENT_STATUS.md`.

## Ajouter un connecteur

Écrire le connecteur dans `packages/integrations/src`, l'ajouter à `connectors`, déclarer ses variables dans `.env.example`, tester avec des réponses HTTP simulées, puis compléter [docs/integrations/README.md](docs/integrations/README.md).
