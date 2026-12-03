'use client';
import { cx } from '@unira/ui';
import { FlaskConical } from 'lucide-react';
import { siAsana, siDiscord, siDropbox, siFigma, siGithub, siGitlab, siGmail, siGooglecalendar, siGoogledrive, siJira, siLinear, siNotion, siTrello } from 'simple-icons';

const icons: Record<string, { path: string }> = { gmail: siGmail, 'google-calendar': siGooglecalendar, 'google-drive': siGoogledrive, notion: siNotion, github: siGithub, gitlab: siGitlab, jira: siJira, linear: siLinear, dropbox: siDropbox, asana: siAsana, trello: siTrello, figma: siFigma, discord: siDiscord };
// Slack et Microsoft ne publient pas leur logo dans Simple Icons : initiales neutres.
const letters: Record<string, string> = { slack: 'Sl', outlook: 'Ou', 'microsoft-calendar': 'Ca', teams: 'Te' };
export function ProviderIcon({ id, className }: { id: string; className?: string }) {
  return (
    <span aria-hidden className={cx('grid size-8 shrink-0 place-items-center rounded-lg border border-line bg-raised text-muted', className)}>
      {icons[id] ? <svg viewBox="0 0 24 24" className="size-1/2" fill="currentColor"><path d={icons[id].path} /></svg> : id === 'demo' ? <FlaskConical className="size-1/2" /> : <span className="text-[11px] font-semibold">{letters[id] ?? id.slice(0, 2)}</span>}
    </span>
  );
}
