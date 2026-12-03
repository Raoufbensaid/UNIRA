# État du développement

Mis à jour le 2026-12-03. Résultats de la dernière vérification : section « Vérifié ».

## Modules

| Module | Web | Mobile |
| --- | --- | --- |
| Dashboard, Unified Inbox, Mail, Chat, Calendar, Search, AI Assistant | Fait | Fait |
| Workspace (documents, tâches) | Fait | Tâches |
| Automation Center, Team Management, Billing | Fait | Sur le web |
| Integrations Hub | Fait | Connexion et état |
| Settings | Fait | Profil et appareils ; export et suppression sur le web |

« Fait » signifie développé et relié à l'API. Les services externes n'ont été exercés qu'avec des réponses simulées ou la source de démonstration.

## Vérifié
Exécuté le 2026-12-03 sur le poste de développement (Windows, PostgreSQL et Redis locaux) :
- Typage : 14 tâches sur 14. Tests unitaires et d'API : 77 réussis sur 77.
- Construction de l'API, du worker et du web.
- Parcours de bout en bout dans Edge : réussi, aucune violation axe (WCAG 2.2 A/AA) sur 16 pages en deux tailles et en thème sombre.
- Export des bundles iOS et Android.
- Aucun nom de secret serveur dans les fichiers publics du web ni dans les bundles mobiles.

Vérifié le 2026-12-02 : l'API refuse une configuration de production dangereuse et masque Swagger en production ; revue de sécurité du code.

## Non vérifié
- Fournisseurs réels, sauf la lecture Gmail et Google Calendar et l'envoi SMTP, essayés le 2026-12-03 (actions Gmail confirmées par l'utilisateur ; Gemini, par son API compatible OpenAI, essayé sur des textes inventés) : Slack, IA Anthropic, embeddings, Stripe, Sentry, OpenTelemetry.
- Docker Compose sur un vrai serveur. L'essai de la pile complète et d'une restauration réussit dans la CI depuis le 2026-12-03, sur `localhost`, sans fournisseur réel.
- Application ouverte sur iPhone avec Expo Go le 2026-12-03 (retour de l'utilisateur), sans essai détaillé : balayage, appui long, push, liens profonds, OAuth, cache hors ligne. Le mobile a été parcouru dans un aperçu web de développement.
- Charge et performance sous trafic réel ; lecteur d'écran (seul le contrôle automatique axe a été fait).

## Dépendances externes manquantes
Identifiants OAuth de chaque fournisseur, clé IA, clés et tarifs Stripe, SMTP, domaine et serveur, `extra.eas.projectId`, comptes Apple et Google, adresse de contact sécurité.

## Publication
Dépôt GitHub public depuis le 2026-12-03, sans licence : tous droits réservés. La page d'accueil peut être publiée sur Vercel ; l'application elle-même n'est pas en ligne, voir [deployment](deployment/README.md).

## Limites connues
- Fournisseurs : voir [integrations](integrations/README.md).
- « Transférer » n'envoie que le texte. L'adresse e-mail d'un compte ne peut pas être changée.
- Recherche sémantique limitée aux 3 000 derniers éléments, sans pgvector.
- Révocation chez le fournisseur à faire à la main. Pas de double authentification.
- Mobile : pièces jointes, export et suppression du compte sur le web ; pas de biométrie.
- Les événements de démonstration peuvent tomber la nuit.
- Alertes de dépendances : voir [SECURITY.md](../SECURITY.md).

## Prochaines tâches
Voir [ROADMAP.md](../ROADMAP.md). Décisions : [ARCHITECTURE.md](../ARCHITECTURE.md).

## Reprise en local
`pnpm services` (PostgreSQL 5544, Redis 6380). Ne pas toucher au PostgreSQL du port 5433, qui n'appartient pas à UNIRA.
