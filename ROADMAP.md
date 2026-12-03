# Feuille de route

## Avant une première mise en ligne
1. Créer les applications OAuth et essayer chaque connecteur avec un compte réel.
2. Essayer l'application mobile sur appareils iOS et Android : balayage, push, liens profonds, OAuth, hors ligne.
3. Remplacer le retour OAuth mobile `unira://` par des liens HTTPS vérifiés (Universal Links, App Links), une fois le domaine et les comptes Apple et Google disponibles.
4. Construire les images Docker, exécuter la CI, déployer sur un serveur de préproduction, tester une restauration de sauvegarde.
5. Stripe en mode test : souscription, changement d'offre, impayé, annulation.
6. Faire rédiger les conditions d'utilisation, la politique de confidentialité et les accords de sous-traitance.
7. Vérification Google des scopes Gmail restreints, test d'intrusion externe.

## Ensuite
- Retrait des événements supprimés chez le fournisseur, réponse aux invitations.
- pgvector ou index dédié pour la recherche sémantique.
- Pièces jointes en envoi et transfert, dossiers Outlook au-delà de la boîte de réception.
- Changement d'adresse e-mail, double authentification, passkeys, SSO.
- Mobile : biométrie, pièces jointes, export et suppression du compte.
- Interface en anglais.

## Connecteurs non développés
Trello, Microsoft Teams, Figma, Discord. Ils apparaissent dans le catalogue avec la mention « Non développé ».
