# Architecture

```
web (Next.js) ─┐                        ┌─ PostgreSQL
               ├─ API (NestJS) ─────────┤
mobile (Expo) ─┘   REST + WebSocket     └─ Redis ── worker (BullMQ) ── fournisseurs
```

Le web et l'API partagent une seule origine publique : Next redirige `/api` en local, Caddy en production. L'API reçoit les requêtes ; tout travail long ou périodique passe par le worker.

| Dossier | Rôle |
| --- | --- |
| `apps/web` | Les 12 modules, page d'accueil, connexion |
| `apps/mobile` | Application iOS et Android |
| `apps/api` | REST, WebSocket, webhooks, rappels OAuth |
| `apps/worker` | Synchronisation, automatisations, e-mails, rappels, nettoyage |
| `packages/engine` | Logique commune à l'API et au worker : configuration, synchronisation, recherche, notifications, automatisations, télémétrie |
| `packages/integrations` | Connecteurs et client HTTP à liste d'hôtes autorisés |
| `packages/ai` | Fournisseurs d'IA et d'embeddings, citations |
| `packages/auth` | Argon2id, jetons, chiffrement AES-256-GCM |
| `packages/permissions` | Rôles, permissions, offres et limites |
| `packages/validation` | Schémas Zod des entrées |
| `packages/database` | Schéma Prisma et migrations |
| `packages/client` | Types de réponse, client HTTP, temps réel, formats : web et mobile |
| `packages/ui`, `packages/brand` | Composants web, jetons et logos officiels |

## Flux principaux

**Synchronisation.** Chaque minute, le worker met en file les intégrations dues. Le connecteur lit les nouveautés depuis son curseur, `engine/sync` les enregistre, met à jour la recherche, déclenche les automatisations et les notifications, puis Redis prévient les clients connectés par WebSocket. Un webhook ne fait qu'avancer la prochaine relève : son contenu n'est jamais enregistré.

**Écriture.** Archiver, répondre ou modifier un événement part chez le fournisseur. Une modification refusée est annulée localement et signalée à l'utilisateur.

**Recherche et IA.** La recherche textuelle PostgreSQL, complétée par des embeddings s'ils sont configurés, ne porte que sur le contenu du demandeur. L'assistant reçoit ces extraits comme données non fiables, n'a aucun outil, et ses citations sont vérifiées par le serveur. Il propose des tâches ; seul l'utilisateur les crée.

## Décisions

- **Propriété du contenu** : `(organisation, utilisateur)`. Un administrateur ne lit pas le contenu des membres. Les tâches appartiennent à l'organisation ; un invité ne voit que les siennes.
- **`engine` et `client`** remplacent les paquets `types`, `config`, `notifications` et `utils` prévus, pour éviter de petits paquets interdépendants.
- **Sessions opaques en base** plutôt que JWT : révocation immédiate.
- **Pas de pgvector** : absent de l'installation locale. La similarité est calculée sur les 3 000 derniers éléments.
- **React 19.3.0 partout**, exigé par React Native 0.88.
- **Logo horizontal** : cadre élargi de 210 à 240, car la planche coupait le « A » final. Les tracés sont inchangés.
- **Interface en français** uniquement.
