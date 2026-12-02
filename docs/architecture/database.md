# Base de données

PostgreSQL 16 ou plus, Prisma. Référence : [schema.prisma](../../packages/database/prisma/schema.prisma).

| Domaine | Modèles |
| --- | --- |
| Comptes | User, Session, VerificationToken, PushToken |
| Organisations | Organization, OrganizationMember, Invitation, AuditLog |
| Connexions | Integration, EncryptedToken, OAuthState, SyncCursor, SyncJob, WebhookDelivery |
| Contenu synchronisé, privé à son propriétaire | UnifiedEvent, Email, Message, CalendarEvent, DocumentReference, SearchDocument |
| Travail | Task, Notification, Automation, AutomationExecution |
| IA | AIConversation, AIMessage, AIUsage |
| Facturation | Subscription, Invoice |

`UnifiedEvent` alimente la boîte unifiée et renvoie à l'élément d'origine par `refType` et `refId`. `SearchDocument` porte le texte indexé.

## Migrations

- Développement : `pnpm db:migrate`. Production : `pnpm db:deploy`, ou la cible Docker `migrate`.
- Sauvegarder avant toute migration de production. Ajouter d'abord, migrer les données, supprimer dans une version suivante.

## Nettoyage automatique quotidien

E-mails, messages, événements et index : durée choisie par l'organisation (365 jours par défaut, de 7 à 3650). Références de documents : conservées jusqu'à la déconnexion. Notifications et exécutions d'automatisation : 90 jours. Journaux de synchronisation et webhooks : 30 jours. Audit : 365 jours. Sessions expirées : supprimées.
