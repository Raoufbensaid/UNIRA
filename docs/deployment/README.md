# Déploiement

**L'API, le worker, PostgreSQL et Redis ne sont hébergés nulle part.** Seule la page d'accueil est préparée pour Vercel (section suivante). La CI GitHub construit les images avec succès, mais elles n'ont jamais été exécutées. Les essayer d'abord en préproduction.

## Page d'accueil sur Vercel

Vercel n'héberge que `apps/web` (répertoire racine du projet Vercel). L'API NestJS avec WebSocket et le worker BullMQ demandent un serveur permanent.

- Sans `API_INTERNAL_URL`, le site est en mode « page d'accueil seule » : toute autre adresse y renvoie, `/api` répond 404 et la page annonce que la création de compte n'est pas ouverte. Aucune variable ni aucun secret n'est nécessaire.
- Pour ouvrir l'application plus tard : héberger l'API, définir `API_INTERNAL_URL` et `WS_ORIGIN` sur Vercel, puis redéployer. Le temps réel et les adresses OAuth sont alors à vérifier avec le domaine définitif.
- Déployer depuis une copie propre du dépôt (`git archive HEAD`), jamais depuis le dossier de travail, qui contient `.env`.

## Serveur unique avec Docker Compose

1. Faire pointer le domaine vers le serveur et ouvrir les ports 80 et 443.
2. Créer `deploy/production.env` à partir de `.env.example`, avec au minimum :
   ```
   NODE_ENV=production
   DATABASE_URL=postgresql://unira:MOT_DE_PASSE@postgres:5432/unira
   REDIS_URL=redis://redis:6379
   WEB_URL=https://app.exemple.fr
   API_PUBLIC_URL=https://app.exemple.fr
   TOKEN_ENCRYPTION_KEYS=1:CLE
   TRUST_PROXY=1
   SMTP_URL=smtps://...
   MAIL_FROM=UNIRA <no-reply@exemple.fr>
   ```
   Retirer `DEMO_CONNECTOR`. La clé se génère avec `node -e "console.log(require('crypto').randomBytes(32).toString('base64'))"`.
3. Créer `deploy/.env` avec `POSTGRES_PASSWORD` (le même, sans caractère réservé aux URL) et `UNIRA_DOMAIN=app.exemple.fr`.
4. Depuis la racine : `docker compose -f deploy/docker-compose.yml up -d --build`.
5. Vérifier `https://app.exemple.fr/api/health`.

Ces deux fichiers sont exclus de Git et de l'image. `TRUST_PROXY` doit valoir le nombre exact de proxys : trop haut, un client peut falsifier son adresse IP ; trop bas, tous les clients partagent les mêmes limites de débit.

## Exploitation

- **Sauvegardes** : `pg_dump` quotidien, chiffré, hors du serveur, avec restauration testée. Conserver `TOKEN_ENCRYPTION_KEYS` **séparément** : sans elle, les connexions OAuth sont perdues.
- **Redis** contient les files : persistance activée et `noeviction`.
- **Montée en charge** : API et worker sont multipliables. L'exemple garde une base et un Redis uniques, donc sans haute disponibilité.
- **Retour arrière** : redéployer l'image précédente. Les migrations ne se défont pas : restaurer la sauvegarde si nécessaire.
- **Observabilité** : `SENTRY_DSN`, `OTEL_EXPORTER_OTLP_ENDPOINT`.

## Stripe

Créer trois tarifs récurrents, renseigner `STRIPE_PRICE_*` et un webhook vers `/api/billing/webhook` avec les événements `checkout.session.completed`, `customer.subscription.*` et `invoice.*`. Essayer en mode test avant toute clé réelle.

## Mobile

1. `npx eas-cli login` puis `npx eas-cli init` dans `apps/mobile` : ajoute `extra.eas.projectId`, nécessaire aux notifications push.
2. Définir `EXPO_PUBLIC_API_URL` et `EXPO_PUBLIC_WEB_URL` en https. Ces valeurs sont publiques.
3. Configurer APNs et FCM, construire avec EAS, essayer sur appareil, puis soumettre. Comptes Apple Developer et Google Play requis.
