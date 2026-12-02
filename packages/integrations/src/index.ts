import type { Connector, Item } from './core';
import { gmail, googleCalendar, googleDrive } from './google';
import { microsoftCalendar, outlook } from './microsoft';
import { asana, dropbox, github, gitlab, jira, linear, notion, slackConnector } from './work';
export * from './core';

const at = (now: Date, hours: number) => new Date(now.getTime() + hours * 36e5);

/** Source locale sans réseau. Chaque contenu porte la mention « Démo » et passe par le vrai moteur de synchronisation. */
export const demo: Connector = {
  id: 'demo', name: 'Démonstration', category: 'demo', pollMinutes: 1440, hosts: [], description: 'Contenus fictifs pour découvrir UNIRA sans connecter de compte réel.',
  permissions: ['Aucun accès externe : contenus fictifs générés par UNIRA'],
  account: async () => ({ id: 'demo', label: 'Données de démonstration' }),
  async *sync({ cursors, now }) {
    if (cursors.done) return;
    const mail = (n: number, from: string, subject: string, body: string, hours: number, o: { important?: boolean; read?: boolean } = {}): Item => ({
      type: 'email', externalId: `m${n}`, threadId: `t${n}`, fromName: from, fromEmail: `${from.split(' ')[0]!.toLowerCase()}@demo.invalid`, to: ['vous@demo.invalid'], cc: [], subject: `[Démo] ${subject}`, snippet: body.slice(0, 160), bodyText: body, labels: ['INBOX'], attachments: [],
      read: !!o.read, starred: false, archived: false, draft: false, sentAt: at(now, hours),
      event: { kind: 'email', title: `[Démo] ${subject}`, snippet: body.slice(0, 160), actor: from, occurredAt: at(now, hours), read: !!o.read, important: !!o.important },
    });
    const msg = (n: number, author: string, text: string, hours: number, mentionsMe = false): Item => ({
      type: 'message', externalId: `c${n}`, channelId: 'lancement', channelName: 'demo-lancement', channelKind: 'channel', author, text, mentionsMe, files: [], sentAt: at(now, hours),
      event: mentionsMe ? { kind: 'mention', title: `[Démo] ${author} vous a mentionné dans #demo-lancement`, snippet: text, actor: author, occurredAt: at(now, hours), important: true } : undefined,
    });
    const meeting = (n: number, title: string, hours: number, minutes: number): Item => ({
      type: 'calendar', externalId: `e${n}`, calendarId: 'demo', title: `[Démo] ${title}`, description: 'Événement fictif.', location: 'Salle Optique', startsAt: at(now, hours), endsAt: at(now, hours + minutes / 60), allDay: false, attendees: [{ email: 'paul@demo.invalid', name: 'Paul Martin' }], canEdit: false, reminderMin: 10,
    });
    const doc = (n: number, kind: 'page' | 'issue', title: string, excerpt: string, hours: number): Item => ({
      type: 'document', externalId: `d${n}`, kind, title: `[Démo] ${title}`, excerpt, container: 'Démonstration', status: kind === 'issue' ? 'En cours' : undefined, author: 'Claire Dubois', url: 'https://example.com/', updatedAt: at(now, hours),
    });
    yield {
      items: [
        mail(1, 'Paul Martin', 'Lancement du projet : date confirmée', 'Bonjour,\n\nLe lancement du projet est confirmé pour jeudi. Peux-tu valider la page d’accueil avant mercredi 18 h ?\n\nPaul', -1.5, { important: true }),
        mail(2, 'Claire Dubois', 'Compte rendu du comité produit', 'Trois décisions : priorité à la recherche, report du module export, recrutement d’un designer.', -5),
        mail(3, 'Inès Morel', 'Facture de novembre', 'La facture de novembre est disponible. Échéance dans trente jours.', -26, { read: true }),
        msg(1, 'Claire Dubois', 'La maquette finale est prête pour relecture.', -4),
        msg(2, 'Paul Martin', '@vous peux-tu relire le message de lancement du projet avant ce soir ?', -2, true),
        meeting(1, 'Point lancement', 2, 30), meeting(2, 'Revue de design', 2.25, 45), meeting(3, 'Comité produit', 50, 60),
        doc(1, 'page', 'Plan de lancement', 'Étapes : validation de la page, message client, ouverture progressive, bilan à J+7.', -8),
        doc(2, 'issue', 'UNI-402 Corriger le tri des résultats', 'Les résultats du même jour apparaissent dans le désordre.', -3),
      ],
      cursors: { done: '1' },
    };
  },
};

export const connectors: Connector[] = [gmail, googleCalendar, slackConnector, notion, outlook, microsoftCalendar, github, gitlab, jira, linear, googleDrive, dropbox, asana];
export const planned = [
  { id: 'trello', name: 'Trello', category: 'project', description: 'Trello n’utilise pas OAuth 2.0 : un flux dédié est nécessaire.' },
  { id: 'teams', name: 'Microsoft Teams', category: 'chat', description: 'La lecture des canaux demande l’accord d’un administrateur Microsoft 365.' },
  { id: 'figma', name: 'Figma', category: 'docs', description: 'Connecteur à développer.' },
  { id: 'discord', name: 'Discord', category: 'chat', description: 'Discord n’autorise pas la lecture des messages privés par une application tierce.' },
] as const;
export const demoEnabled = () => process.env.DEMO_CONNECTOR === '1' && process.env.NODE_ENV !== 'production';
export function getConnector(id: string): Connector | undefined {
  return id === 'demo' ? (demoEnabled() ? demo : undefined) : connectors.find((c) => c.id === id);
}
