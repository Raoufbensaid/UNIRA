# API REST et temps réel

Contrat complet : [openapi.json](openapi.json), généré par l'API. Hors production, l'interface Swagger est sur `http://localhost:4000/api/docs`. Pour régénérer le fichier : télécharger `http://localhost:4000/api/openapi.json`, API démarrée.

## Authentification

- **Web** : cookie `unira_session`. Toute écriture exige l'en-tête `x-unira: 1` et, si le navigateur envoie `Origin`, une origine égale à `WEB_URL`.
- **Mobile** : `Authorization: Bearer <jeton>`, rendu à la connexion.
- **Organisation** : en-tête `x-org-id`, ou `?org=` sur les lectures.

## Conventions

- Les listes paginées rendent `{ items, nextCursor }` ; repasser `nextCursor` dans `cursor`.
- Les erreurs rendent `{ statusCode, message }`, message en français affichable.
- 401 session absente, 403 permission ou origine, 404 ressource absente **ou appartenant à quelqu'un d'autre**, 429 limite de débit, 503 fournisseur qui limite les requêtes.

## WebSocket

`POST /api/auth/ws-ticket` rend un ticket à usage unique, valable 30 secondes, puis connexion sur `/ws`. Les messages indiquent quelles données recharger ; ils ne remplacent pas l'API. `connectLive` (`packages/client`) gère tickets et reconnexions.

## Webhooks reçus

| Route | Vérification |
| --- | --- |
| `POST /api/webhooks/slack` | Signature Slack, horodatage de moins de 5 minutes |
| `POST /api/billing/webhook` | Signature Stripe |
