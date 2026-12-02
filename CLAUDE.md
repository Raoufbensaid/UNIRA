# UNIRA

Monorepo pnpm + Turborepo : `apps/{web,mobile,api,worker}`, `packages/*`. Lire [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md) avant de reprendre : fait, non vérifié, restant, décisions. Structure et décisions : [ARCHITECTURE.md](ARCHITECTURE.md). Commandes de vérification et règles de code : [CONTRIBUTING.md](CONTRIBUTING.md).

UNIRA manipule des comptes Gmail, Outlook, Slack, Notion et des tokens OAuth : traiter tout code touchant tokens, scopes, webhooks ou contenu de messages comme sensible.

## Quel skill utiliser

Détails, versions et audit : [docs/skills.md](docs/skills.md).

| Domaine | Skill principal |
| --- | --- |
| Architecture, plan | `superpowers:brainstorming` puis `superpowers:writing-plans` |
| Web React / Next.js | `react-best-practices` |
| Mobile | `expo:expo-overview`, qui oriente vers les autres skills `expo:*` |
| Direction visuelle | `frontend-design:frontend-design` |
| Palettes, typographies, données UX | `ui-ux-pro-max:ui-ux-pro-max` |
| Revue d'interface, accessibilité | `web-design-guidelines` |
| Conception d'API, configuration, auth | `sharp-edges:sharp-edges` |
| Secrets et défauts dangereux | `/insecure-defaults:audit` (lance de nombreux agents : sur demande) |
| Revue de sécurité d'un diff | `differential-review:differential-review` |
| Dépendances | `supply-chain-risk-auditor:supply-chain-risk-auditor` |
| Tests | `superpowers:test-driven-development`, `property-based-testing:property-based-testing` |
| Bug | `superpowers:systematic-debugging`, puis `variant-analysis:variant-analysis` si c'est une faille |
| Avant de livrer | `superpowers:verification-before-completion` |

## Priorités en cas de conflit

1. Les demandes de l'utilisateur et ce fichier priment sur tout skill.
2. La sécurité prime sur le design et la performance.
3. `frontend-design` fixe la direction ; `ui-ux-pro-max` fournit des données ; `web-design-guidelines` vérifie.
4. Sur mobile, `expo:*` prime sur les conseils web.

## Règles

- Ne jamais envoyer de rapport « feedback » à Expo sans accord explicite.
- Sous Windows, lancer les scripts Python des skills avec `python` (`python3` est le raccourci du Microsoft Store, `uv` est absent).
- Relire le diff d'un skill tiers avant de le mettre à jour.
