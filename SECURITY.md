# Sécurité

Signaler une faille en privé au responsable du projet, jamais dans un ticket public. **Aucune adresse de contact n'est encore définie : à renseigner avant toute mise en ligne.**

## Mesures en place

- **Mots de passe** : Argon2id. Sessions opaques de 30 jours, stockées hachées, révocables une par une.
- **Cookies** : `HttpOnly`, `SameSite=Lax`, `Secure` en production. Toute écriture par cookie exige l'en-tête `x-unira` et une origine égale à `WEB_URL`.
- **Jetons OAuth** : AES-256-GCM lié à l'intégration, clés versionnées, jamais renvoyés au client. État OAuth lié à la session, PKCE si le fournisseur le gère.
- **Cloisonnement** : rôles vérifiés par l'API à chaque requête ; contenu limité à son propriétaire.
- **Limites de débit** dans Redis, plus strictes pour la connexion et les e-mails.
- **Requêtes sortantes** : HTTPS et liste d'hôtes par connecteur.
- **Webhooks** : signatures Slack et Stripe vérifiées, livraisons dédupliquées.
- **WebSocket** : ticket à usage unique valable 30 secondes.
- **Web** : CSP avec nonce. **Mobile** : jeton dans le coffre du système, cache chiffré.
- **IA** : consentement de l'organisation et de l'utilisateur, aucun outil, contenu externe isolé comme non fiable.
- **Configuration** : `NODE_ENV` vaut `production` par défaut ; l'API refuse de démarrer avec une configuration de production dangereuse.

## Faire tourner les clés

Ajouter la nouvelle version en tête de `TOKEN_ENCRYPTION_KEYS` (`2:NOUVELLE,1:ANCIENNE`) et redémarrer l’API et le worker. Les jetons ne sont rechiffrés que lorsque le fournisseur en délivre de nouveaux ; ceux qui n’expirent pas gardent l’ancienne clé. Chaque valeur de `EncryptedToken` commence par sa version : ne retirer une clé que si plus aucune valeur ne l’utilise. Une clé perdue oblige les utilisateurs concernés à reconnecter leurs sources.

## Risques connus

- **OAuth mobile** : une application malveillante installée sur le téléphone peut réclamer le schéma `unira://`. Le code seul ne lui suffit pas (secret du serveur, session d'origine exigée), mais elle pourrait lancer une demande depuis son propre compte UNIRA. Une page affiche donc le compte destinataire avant de rendre le code. Cela réduit le risque sans le supprimer : passer aux liens HTTPS vérifiés avant publication.
- Pas de double authentification ni de test d'intrusion externe.
- Déconnecter une source efface les données et jetons d'UNIRA ; l'accès doit aussi être révoqué chez le fournisseur.
- `pnpm audit --prod` (2 décembre 2026) : 1 alerte élevée (`effect`, via la ligne de commande Prisma) et 3 modérées (`@stablelib/ed25519`, `minimatch` deux fois). Elles viennent de dépendances indirectes et ne sont pas corrigées ; à revoir à chaque mise à jour.
