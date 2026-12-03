# Journal des modifications

## Non publié

- Application web : les 12 modules.
- Page d’accueil publique, et mode « page d’accueil seule » sur Vercel sans API.
- Application mobile iOS et Android (bundles exportés, pas encore essayée sur appareil).
- API REST et WebSocket, worker, 13 connecteurs et une source de démonstration.
- Assistant IA avec sources citées, automatisations, facturation Stripe.
- Revue de sécurité : limites de connexion par adresse et par IP, délai constant sur « mot de passe oublié », configuration de production vérifiée au démarrage.
- Sécurité : redirection ouverte après connexion corrigée ; confirmation du compte destinataire avant le retour OAuth mobile ; demandes expirées refusées.
- Gmail : première relève par étapes et reprise ; les quotas Google et GitHub signalés par un 403 sont traités comme des limites, pas comme des erreurs.
- Assistant : un guide de l’application est fourni comme source, pour répondre aux questions sur UNIRA.
- Accessibilité : contrôle axe WCAG 2.2 A/AA dans le parcours de bout en bout.
- Serveur : script de configuration, sauvegarde quotidienne de la base, essai de la pile complète dans la CI.
- Dockerfile, exemple Docker Compose avec Caddy, CI GitHub Actions.
