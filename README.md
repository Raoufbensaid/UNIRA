# UNIRA

Espace de travail unifié : e-mails, messages, réunions, documents et tickets de plusieurs services dans une seule application web et mobile. *Everything, intelligently connected.*

État réel du projet, avec ce qui n'est pas vérifié : [docs/DEVELOPMENT_STATUS.md](docs/DEVELOPMENT_STATUS.md).

## Démarrer en local

Prérequis : Node 24, pnpm 10, et PostgreSQL 16 ou plus installé localement avec Redis, ou Docker (`docker compose up -d`).

| Commande | Effet |
| --- | --- |
| `pnpm install` | Dépendances |
| `pnpm run setup` | Crée `.env` avec des secrets aléatoires, génère les logos, démarre les services, applique les migrations |
| `pnpm dev` | API (4000), worker et web (3000) |
| `pnpm dev:mobile` | Application Expo ; définir `EXPO_PUBLIC_API_URL` pour un téléphone |
| `pnpm services` / `pnpm services:stop` | PostgreSQL (5544) et Redis (6380) locaux, données dans `.data/` |

Ouvrir http://localhost:3000 et créer un compte. Sans SMTP, les e-mails sont écrits dans `apps/api/.data/outbox`. Avec `DEMO_CONNECTOR=1`, une source de démonstration, dont tous les contenus sont préfixés « [Démo] », permet d'essayer l'application sans compte externe.

## Documentation

- [Architecture](ARCHITECTURE.md) et [base de données](docs/architecture/database.md)
- [API](docs/api/README.md)
- [Connecteurs et configuration OAuth](docs/integrations/README.md)
- [Déploiement](docs/deployment/README.md)
- [Sécurité](SECURITY.md) et [données personnelles](docs/security/privacy.md)
- [Contribuer](CONTRIBUTING.md), [feuille de route](ROADMAP.md), [journal](CHANGELOG.md)
