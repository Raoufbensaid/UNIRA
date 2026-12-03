# Déploiement

**L'API, le worker, PostgreSQL et Redis ne sont hébergés nulle part.** Seule la page d'accueil est préparée pour Vercel (section suivante). La CI contient un essai de la pile complète sur `localhost` (`deploy/essai.mjs`). Aucun vrai serveur n'a été essayé : commencer par une préproduction.

## Page d'accueil sur Vercel

Vercel n'héberge que `apps/web` (répertoire racine du projet Vercel). L'API NestJS avec WebSocket et le worker BullMQ demandent un serveur permanent.

- Sans `API_INTERNAL_URL`, le site est en mode « page d'accueil seule » : toute autre adresse y renvoie, `/api` répond 404 et la page annonce que la création de compte n'est pas ouverte. Aucune variable ni aucun secret n'est nécessaire.
- Pour ouvrir l'application plus tard : héberger l'API, définir `API_INTERNAL_URL` et `WS_ORIGIN` sur Vercel, puis redéployer. Le temps réel et les adresses OAuth sont alors à vérifier avec le domaine définitif.
- Déployer depuis une copie propre du dépôt (`git archive HEAD`), jamais depuis le dossier de travail, qui contient `.env`.

## Serveur unique avec Docker Compose

Il faut un serveur Linux avec Docker et Compose, un nom de domaine et un compte d'envoi d'e-mails. Les commandes se lancent depuis la racine du dépôt, sur le serveur.

1. Faire pointer le domaine vers le serveur et ouvrir les ports 80 et 443. Ne pas ouvrir PostgreSQL ni Redis : la pile ne les publie pas.
2. Créer la configuration, avec des secrets tirés au hasard :
   ```
   docker run --rm --user "$(id -u):$(id -g)" -v "$PWD:/w" -w /w node:24-slim node scripts/prepare-server.mjs app.exemple.fr
   ```
   Le script crée `deploy/production.env` et `deploy/.env`, et refuse de remplacer des fichiers existants.
3. Dans `deploy/production.env`, remplir `SMTP_URL` et `MAIL_FROM` (l'API refuse de démarrer sans SMTP), puis les services voulus. Ne pas recopier le `.env` du poste de développement.
4. Démarrer : `docker compose -f deploy/docker-compose.yml up -d --build`.
5. Vérifier `https://app.exemple.fr/api/health`, puis créer un compte.
6. Chez chaque fournisseur OAuth, ajouter l'adresse de retour du nouveau domaine, voir [integrations](../integrations/README.md).

Ces deux fichiers sont exclus de Git et de l'image. `TRUST_PROXY` doit valoir le nombre exact de proxys : trop haut, un client peut falsifier son adresse IP ; trop bas, tous les clients partagent les mêmes limites de débit.

## Exploitation

- **Sauvegardes** : le service `backup` fait un `pg_dump` au démarrage puis chaque jour, et garde sept jours dans le volume `backups`. Ce volume est sur le même serveur et n'est pas chiffré : copier régulièrement les fichiers ailleurs, chiffrés. Copie : `docker compose -f deploy/docker-compose.yml cp backup:/backups ./sauvegardes`. Restauration à essayer d'abord dans une base vide, avec `pg_restore`. Conserver `TOKEN_ENCRYPTION_KEYS` **séparément** : sans elle, les connexions OAuth sont perdues.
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
