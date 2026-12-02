# Skills UNIRA : inventaire et audit (2026-12-02)

Tout ce qui a été ajouté l'est au niveau projet (`.claude/`), sans effet sur les autres projets.

## Par domaine

| Domaine | Skills | Origine |
| --- | --- | --- |
| Architecture, méthode | `superpowers:*` | déjà installé, 7.0.2 (version du dépôt) |
| Frontend web | `react-best-practices` | ajouté, copie de vercel-labs/agent-skills |
| Mobile | `expo:*` | ajouté, 1.17.3 |
| UI/UX | `frontend-design`, `ui-ux-pro-max:*` (2.15.0) | déjà installés |
| UI/UX, revue | `web-design-guidelines` | ajouté, copie de vercel-labs/agent-skills |
| Sécurité | `static-analysis` 1.5.1, `sharp-edges` 1.1.3, `insecure-defaults` 2.0.3, `supply-chain-risk-auditor` 2.0.4, `differential-review` 1.1.4, `variant-analysis` 2.0.4 | ajoutés, Trail of Bits |
| Sécurité | `security-guidance` (hooks), `security-review` | déjà présents |
| Tests, QA | `property-based-testing` 1.2.3 | ajouté, Trail of Bits |
| Tests, QA | TDD de Superpowers, `code-review`, Playwright MCP | déjà présents |
| Backend | aucun skill dédié | voir « Lacunes » |

## Commits audités

| Dépôt | Commit | Licence |
| --- | --- | --- |
| expo/skills | `a857fb5364531d58c6e702b3398acfbf40bbaf4b` | MIT |
| trailofbits/skills | `149d7b21f4067765b82e67029730b42d228ef4b4` | CC-BY-SA-4.0 |
| vercel-labs/agent-skills | `5a37a6329fbad3666c3207392a6a7c0110e92efb` | MIT déclarée dans `react-best-practices` ; aucune licence détectée par GitHub au niveau du dépôt |

Le commit installé est identique au commit audité pour Expo et Trail of Bits. Les marketplaces ne sont pas épinglées : l'épinglage par SHA demande Claude Code 2.1.324, la version installée est 2.1.317.

Portée de l'audit : hooks, serveurs MCP et droits déclarés ; scripts Expo et workflow `insecure-defaults` lus ; scripts `static-analysis` et `supply-chain-risk-auditor` examinés par recherche de motifs (réseau, exécution, suppression), pas ligne à ligne ; recherche de motifs d'injection dans les `SKILL.md`. Rien de malveillant relevé. Les skills déjà installés n'ont pas été réaudités.

## Choix

- **Expo depuis expo/skills, pas depuis la marketplace officielle** : celle-ci épingle un commit du 2026-10-05 qui embarque encore un skill de télémétrie PostHog (désactivée par défaut) ; Expo a retiré ce skill le 2026-10-21.
- **Vercel par copie**, plutôt que par un installeur tiers : seuls les deux skills demandés, en Markdown et JSON. Le SHA-256 de `web-design-guidelines/references/command.md` correspond à celui annoncé.
- **Doublons** : 7 anciennes copies personnelles d'ui-ux-pro-max (`~/.claude/skills`) sont masquées pour ce projet par `skillOverrides`. Elles ne sont pas supprimées.
- **Écartés** : `fp-check` (hook qui interroge un modèle à chaque fin de tour), `gh-cli` (intercepte les requêtes), `expo-experiments`, `react-native-skills` de Vercel (recoupe Expo), `webapp-testing` d'Anthropic (recoupe Playwright), les plugins smart contracts, C/C++, Rust, etc.

## Prérequis manquants sur ce poste

| Outil | Conséquence |
| --- | --- |
| `semgrep`, `jq` | `static-analysis:semgrep` ne peut pas scanner |
| `codeql` | `static-analysis:codeql` inutilisable |
| `uv` | pour `supply-chain-risk-auditor`, lancer les scripts avec `python` (bibliothèque standard seule ; seul `--help` a été testé) |
| Docker | absent ; utile selon le backend choisi |
| macOS | pas de build iOS local ; passer par EAS Build |
| MCP Expo, Context7 | connexion à autoriser par l'utilisateur ; facultatif |

## Lacunes

À combler une fois la stack choisie :

- Backend et base de données : des plugins `supabase`, `prisma` et `neon` existent dans la marketplace officielle (non audités).
- OAuth multi-fournisseurs, chiffrement et rotation des tokens, webhooks, synchronisation : bon candidat pour un skill UNIRA sur mesure.
- RGPD et politiques des fournisseurs, dont la vérification Google pour les scopes Gmail restreints.
- Tests E2E mobiles, CI/CD, observabilité (plugin `sentry`, non audité).

## Budget de contexte

Les descriptions de skills disposent par défaut de 1 % du contexte ; au-delà, les moins utilisées sont tronquées. Beaucoup de skills vidéo et audio personnels sont actifs : les passer en `name-only` dans `skillOverrides` libérerait de la place.

## Réinstaller sur un autre poste

`.claude/settings.json` active les plugins mais ne les télécharge pas. Exécuter pour chacun : `claude plugin install <plugin>@<marketplace> --scope project`.
