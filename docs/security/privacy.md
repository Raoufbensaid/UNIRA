# Données personnelles

Aide technique à la conformité RGPD. Ce document n'est ni un avis juridique ni une politique de confidentialité.

| Droit | Dans UNIRA |
| --- | --- |
| Accès, portabilité | Réglages, export JSON (`GET /api/auth/export`) |
| Effacement du compte | Réglages (`DELETE /api/auth/me`), sur le web |
| Effacement d'une source | Intégrations, Déconnecter : contenu et jetons sont effacés |
| Durée de conservation | Réglages de l'organisation |
| Consentement IA | Organisation **et** utilisateur, révocable |

**Sous-traitants possibles selon la configuration** : hébergeur, fournisseur SMTP, fournisseur d'IA et d'embeddings, Stripe, Sentry, collecteur OpenTelemetry, Expo (push). Chacun demande un contrat adapté avant mise en ligne.

**À l'assistant IA** sont envoyés la question, l'historique de la conversation et les extraits retenus. Avec les embeddings activés, le texte indexé est aussi transmis au fournisseur configuré.

**Reste à faire hors code** : politique de confidentialité, conditions d'utilisation, registre des traitements, analyse d'impact, procédure de violation de données. Les sauvegardes gardent les données effacées jusqu'à leur expiration : fixer cette durée.
