# Connecteurs

Essayés avec un vrai compte : lecture Gmail et Google Calendar, envoi et archivage Gmail (3 décembre 2026). Les autres connecteurs, ainsi que les modifications du calendrier, n'ont été testés qu'avec des échanges HTTP simulés. Sans identifiants, un connecteur s'affiche « Configuration serveur requise ».

Adresse de retour à déclarer chez **chaque** fournisseur : `{API_PUBLIC_URL}/api/integrations/callback`.

| Connecteur | Variables | Scopes demandés | Relève | Capacités |
| --- | --- | --- | --- | --- |
| Gmail | `GOOGLE_*` | `openid email gmail.modify` | 3 min | Lire, répondre, envoyer, classer |
| Google Calendar | `GOOGLE_*` | `openid email calendar.events` | 5 min | Lire, créer, modifier, supprimer |
| Google Drive | `GOOGLE_*` | `openid email drive.metadata.readonly` | 15 min | Métadonnées des fichiers |
| Outlook | `MICROSOFT_*` | `offline_access User.Read Mail.ReadWrite Mail.Send` | 3 min | Lire, répondre, envoyer, classer |
| Microsoft Calendar | `MICROSOFT_*` | `offline_access User.Read Calendars.ReadWrite` | 5 min | Lire, créer, modifier, supprimer |
| Slack | `SLACK_*` | `channels groups im mpim` (`read`, `history`), `users:read files:read chat:write` | 5 min ou webhook | Lire, envoyer |
| Notion | `NOTION_*` | Pages choisies à l'autorisation | 10 min | Lecture |
| GitHub | `GITHUB_*` | `notifications repo read:user` | 5 min | Lecture |
| GitLab | `GITLAB_*` | `read_api` | 10 min | Lecture |
| Jira | `ATLASSIAN_*` | `read:jira-work read:jira-user offline_access` | 5 min | Lecture |
| Linear | `LINEAR_*` | `read` | 5 min | Lecture |
| Dropbox | `DROPBOX_*` | `account_info.read files.metadata.read` | 15 min | Métadonnées des fichiers |
| Asana | `ASANA_*` | `tasks:read workspaces:read users:read projects:read` | 10 min | Lecture |

`X_*` désigne `X_CLIENT_ID` et `X_CLIENT_SECRET`. Non développés : Trello, Microsoft Teams, Figma, Discord.

## Points propres aux fournisseurs

- **Google** : activer les API Gmail, Calendar et Drive. `gmail.modify` est un scope restreint : vérification Google requise avant une ouverture au public ; avant cela, seuls les utilisateurs de test peuvent se connecter.
- **Quota Gmail** : 6 000 unités par minute et par utilisateur, 60 par message complet. La première relève lit 80 messages, s'interrompt une minute et reprend où elle s'était arrêtée, jusqu'à 600 messages des 30 derniers jours. Google annonce une facturation à la requête au-delà du palier gratuit à partir du 1er avril 2027 : [quotas](https://developers.google.com/workspace/gmail/api/reference/quota).
- **Slack** : les scopes sont des scopes **utilisateur**. Webhook facultatif : `SLACK_SIGNING_SECRET` et Event Subscriptions vers `{API_PUBLIC_URL}/api/webhooks/slack`. `conversations.history` est fortement limité pour les applications commerciales hors Marketplace. Les réponses à d'anciens fils peuvent manquer.
- **Microsoft** : application multi-locataire. Boîte de réception et première pièce jointe seulement.
- **GitHub** : lire les dépôts privés exige `repo`, qui autorise aussi l'écriture. UNIRA ne fait que lire.
- **Jira** : premier site accessible seulement.
- **Calendriers** : un événement supprimé chez le fournisseur peut rester après la resynchronisation hebdomadaire. Pas de réponse aux invitations. Les événements sur la journée ou plusieurs jours se modifient sur le web ou chez le fournisseur.

## Erreurs et débit

Une limite du fournisseur replanifie la relève après le délai demandé. Une autorisation révoquée, ou un secret OAuth erroné, passe la source en « À reconnecter ». Un webhook reçu pendant une relève attend la suivante.
