import type { Passage } from '@unira/ai';
import { connectors, credentialsFor, planned } from '@unira/integrations';
import { plans } from '@unira/permissions';

/**
 * Guide d'UNIRA donné à l'assistant comme une source parmi d'autres, pour qu'il réponde aux questions sur l'application et puisse la citer.
 * À tenir à jour avec l'interface : ne décrire que ce qui existe. 6 000 caractères au plus, limite d'une source.
 */
const text = () => {
  const real = connectors.filter((c) => c.oauth), list = (on: boolean) => real.filter((c) => !!credentialsFor(c) === on).map((c) => c.name).join(', ') || 'aucun';
  return `UNIRA est un espace de travail unifié : il rassemble e-mails, messages, réunions, documents et tickets de plusieurs services, sur le web et sur mobile. Slogan : « Everything, intelligently connected. »

Pages du menu :
- Tableau de bord : résumé de la journée par l'IA à la demande, priorités et tâches, agenda du jour ou de la semaine, activité récente, e-mails non lus, mentions, état des sources. Le bouton de personnalisation, en haut à droite, sert à masquer ou réordonner les blocs.
- Boîte unifiée : tout ce qui arrive de toutes les sources, à lire, marquer important ou archiver.
- E-mail : lire, répondre, transférer, écrire, archiver, mettre en favori. Ces actions s'appliquent aussi dans Gmail ou Outlook. « Transférer » n'envoie que le texte, sans pièce jointe.
- Messagerie : conversations Slack.
- Calendrier : voir, créer, modifier et supprimer des événements. On ne peut pas encore répondre à une invitation.
- Espace de travail : documents et tickets des sources connectées, et tâches de l'équipe.
- Recherche : dans tous ses contenus, avec filtres. Guillemets pour une expression exacte, signe moins pour exclure un mot. Ctrl+K ouvre la palette de commandes.
- Assistant : répond à partir des contenus de l'utilisateur et cite ses sources. Il ne peut rien envoyer, créer ni modifier. Il propose des tâches que l'utilisateur valide.
- Automatisations : « quand, si, alors ». Déclencheurs : nouvel élément, avant une réunion, horaire. Actions : créer une tâche, notifier, marquer important, archiver, préparer un dossier de lecture. Elles n'agissent que dans UNIRA.
- Intégrations : connecter ou déconnecter ses comptes.
- Équipe : membres, invitations, rôles (propriétaire, administrateur, membre, invité), journal d'audit.
- Réglages : profil et apparence, notifications, sécurité et appareils, confidentialité, organisation, facturation.

Connecter Gmail ou une autre source : ouvrir Intégrations, choisir la source dans le catalogue, cliquer sur « Connecter » puis « Continuer », accepter chez le fournisseur. La première synchronisation prend quelques minutes ; pour Gmail, jusqu'à 600 e-mails des 30 derniers jours, par étapes. Une source « À reconnecter » se répare avec le bouton « Reconnecter ». Déconnecter (bouton « Configurer ») efface le contenu d'UNIRA, pas celui du fournisseur.
Sources prêtes sur ce serveur : ${list(true)}.
Sources développées, dont la configuration serveur manque : ${list(false)}.
Pas encore développées : ${planned.map((p) => p.name).join(', ')}.

Confidentialité : les connexions sont personnelles, un administrateur ne lit pas les contenus des membres. Les jetons d'accès sont chiffrés. L'assistant n'envoie des extraits au fournisseur d'IA qu'après accord, à retirer dans Réglages. On peut exporter ses données et supprimer son compte dans Réglages.

Offres et limites : ${Object.values(plans).slice(0, 4).map((p) => `${p.name} (${p.seats} places, ${p.integrations} sources, ${p.aiRequests} demandes d'IA par mois, ${p.automations} automatisations)`).join(' ; ')} ; Enterprise sur mesure.`;
};
export const guide = (): { passage: Passage; source: { title: string; provider: string; url: null; refType: string; refId: string; date: string } } => {
  const title = 'Guide d’UNIRA', provider = 'unira', date = new Date().toISOString();
  return { passage: { title, text: text(), provider, author: 'UNIRA', date }, source: { title, provider, url: null, refType: 'guide', refId: 'unira', date } };
};
