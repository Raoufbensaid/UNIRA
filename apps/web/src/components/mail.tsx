'use client';
import { fmt, providerName, safeUrl, shortDate, type Catalog, type Integration, type MailFlags, type MailFull, type MailRow, type MailThread } from '@unira/client';
import { Badge, Button, Dialog, Empty, Failure, Field, IconButton, Input, ListSkeleton, Notice, Select, Tabs, Textarea, cx, useToast } from '@unira/ui';
import { Archive, ArchiveRestore, ArrowLeft, Download, ExternalLink, Forward, Mail as MailIcon, MailOpen, PenLine, Reply, ReplyAll, Star } from 'lucide-react';
import Link from 'next/link';
import { useDeferredValue, useState } from 'react';
import { api, useAct, useGet, useList, useSession } from '@/lib/api';
import { useSubject } from './aside';
import { More, Page, Split, useUrl } from './page';
import { ProviderIcon } from './provider-icon';

type Folder = 'inbox' | 'starred' | 'drafts' | 'archived' | 'all';
export type Draft = { integrationId?: string; to: string; cc: string; subject: string; body: string; replyToId?: string };
const size = (n: number) => (n > 1048576 ? `${(n / 1048576).toFixed(1).replace('.', ',')} Mo` : `${Math.max(1, Math.round(n / 1024))} ko`);

/** Comptes connectés capables d'envoyer, pour une capacité donnée. */
export function useWritable(ability: 'mail' | 'chat' | 'calendar') {
  const sources = useGet<Integration[]>('/integrations'), catalog = useGet<Catalog>('/integrations/catalog');
  const able = new Set(catalog.data?.connectors.filter((c) => c.can[ability]).map((c) => c.id));
  return { ready: !!sources.data && !!catalog.data, list: (sources.data ?? []).filter((s) => able.has(s.provider) && s.status === 'CONNECTED') };
}

export function MailView() {
  const url = useUrl(), { tz, can } = useSession(), accounts = useWritable('mail');
  const [text, setText] = useState(''), q = useDeferredValue(text.trim()), [draft, setDraft] = useState<Draft | null>(null);
  const folder = (url.get('folder') ?? 'inbox') as Folder, open = url.get('id'), composing = draft ?? (url.get('compose') ? { to: '', cc: '', subject: '', body: '' } : null);
  const list = useList<MailRow>('/mail', { folder, q, integrationId: url.get('account') });
  const rows = list.data?.pages.flatMap((p) => p.items) ?? [], canSend = can('content:write') && accounts.list.length > 0;
  const flag = useAct((v: { id: string; set: Partial<MailFlags> }) => api(`/mail/${v.id}`, { method: 'PATCH', body: v.set }), { refresh: ['mail', 'inbox', 'dashboard'] });
  const show = (m: MailRow) => { url.set({ id: m.id }, !open); if (!m.read && can('content:write')) flag.mutate({ id: m.id, set: { read: true } }); };
  return (
    <Page flush title="E-mail" actions={can('content:write') ? <Button variant="primary" disabled={!canSend} onClick={() => setDraft({ to: '', cc: '', subject: '', body: '' })}><PenLine className="size-4" />Écrire</Button> : null} toolbar={
      <div className="flex flex-wrap items-center gap-2">
        <Tabs<Folder> label="Dossier" value={folder} onChange={(f) => url.set({ folder: f === 'inbox' ? null : f, id: null })} items={[{ id: 'inbox', label: 'Réception' }, { id: 'starred', label: 'Favoris' }, { id: 'drafts', label: 'Brouillons' }, { id: 'archived', label: 'Archives' }, { id: 'all', label: 'Tous' }]} />
        <div className="flex w-full gap-2 lg:ml-auto lg:w-auto"><Input type="search" aria-label="Rechercher dans les e-mails" placeholder="Rechercher dans les e-mails…" value={text} onChange={(e) => setText(e.target.value)} className="min-w-0 lg:w-56" />
          {accounts.list.length > 1 ? <Select aria-label="Compte" value={url.get('account') ?? ''} onChange={(e) => url.set({ account: e.target.value, id: null })} className="lg:w-48"><option value="">Tous les comptes</option>{accounts.list.map((a) => <option key={a.id} value={a.id}>{a.accountLabel}</option>)}</Select> : null}</div>
      </div>}>
      <Split label="E-mails" showDetail={!!open} detail={open ? <Thread key={open} id={open} back={() => url.set({ id: null })} reply={setDraft} act={(id, set) => flag.mutate({ id, set })} /> : <Empty title="Aucun e-mail ouvert">Choisissez un message pour lire tout l’échange.</Empty>} list={<>
        {list.error ? <Failure error={list.error} retry={() => void list.refetch()} /> : list.isPending ? <ListSkeleton /> : !rows.length ? <Empty title={q ? 'Aucun e-mail trouvé' : 'Dossier vide'} action={!accounts.list.length && accounts.ready ? <Link href="/integrations" className="text-sm font-medium underline underline-offset-4">Connecter Gmail ou Outlook</Link> : null}>{q ? 'La recherche porte sur l’objet, l’expéditeur et le texte des messages synchronisés.' : 'Aucun message synchronisé dans ce dossier.'}</Empty> : (
          <ul className="divide-y divide-line">{rows.map((m) => (
            <li key={m.id} className="[contain-intrinsic-size:auto_92px] [content-visibility:auto]"><button type="button" aria-current={open === m.id || undefined} onClick={() => show(m)} className={cx('u-tap flex w-full items-start gap-3 px-4 py-3 text-left', open === m.id ? 'bg-hover' : 'hover:bg-hover/60')}>
              <ProviderIcon id={m.integration.provider} />
              <span className="min-w-0 flex-1"><span className="flex items-baseline gap-2"><span className={cx('min-w-0 flex-1 truncate text-sm', !m.read && 'font-semibold')}>{m.read ? null : <span className="sr-only">Non lu. </span>}{m.draft ? `Brouillon pour ${m.to.join(', ') || 'personne'}` : m.fromName || m.fromEmail}</span><time dateTime={m.sentAt} className="font-mono text-[11px] text-faint">{shortDate(m.sentAt, tz)}</time></span>
                <span className={cx('block truncate text-[13px]', !m.read && 'font-medium')}>{m.subject || '(sans objet)'}</span><span className="flex items-center gap-2 text-[13px] text-muted"><span className="min-w-0 flex-1 truncate">{m.snippet}</span>{m.starred ? <Star aria-label="Favori" className="size-3.5 fill-current" /> : null}{m.attachments.length ? <Badge>{m.attachments.length} PJ</Badge> : null}</span></span>
            </button></li>))}</ul>)}
        <More query={list} />
      </>} />
      {composing && accounts.ready ? <Compose key={JSON.stringify(composing)} draft={composing} accounts={accounts.list} close={() => { setDraft(null); url.set({ compose: null }); }} /> : null}
    </Page>
  );
}

function Compose({ draft, accounts, close }: { draft: Draft; accounts: Integration[]; close: () => void }) {
  const toast = useToast(), [f, setF] = useState({ ...draft, integrationId: draft.integrationId ?? accounts[0]?.id ?? '' }), [cc, setCc] = useState(!!draft.cc);
  const set = (k: keyof Draft) => (e: { target: { value: string } }) => setF((x) => ({ ...x, [k]: e.target.value }));
  const split = (s: string) => s.split(/[,;\s]+/).filter(Boolean);
  const send = useAct((asDraft: boolean) => api('/mail', { body: { integrationId: f.integrationId, to: split(f.to), cc: split(f.cc), subject: f.subject, body: f.body, replyToId: f.replyToId, asDraft } }), { refresh: ['mail'], onSuccess: (_r, asDraft) => { toast(asDraft ? 'Brouillon enregistré chez votre fournisseur' : 'E-mail envoyé'); close(); } });
  const leave = (v: boolean) => { if (!v && (f.body === draft.body && f.to === draft.to || confirm('Abandonner ce message ?'))) close(); };
  return (
    <Dialog wide open onOpenChange={leave} title={f.replyToId ? 'Répondre' : 'Nouveau message'}>
      {!accounts.length ? <Notice>Connectez Gmail ou Outlook pour écrire un e-mail.</Notice> : (
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); send.mutate(false); }}>
          <Field label="De">{(p) => <Select {...p} value={f.integrationId} disabled={!!f.replyToId} onChange={set('integrationId')}>{accounts.map((a) => <option key={a.id} value={a.id}>{a.accountLabel} ({providerName(a.provider)})</option>)}</Select>}</Field>
          <Field label="À" hint="Séparez les adresses par une virgule.">{(p) => <Input {...p} required inputMode="email" autoComplete="off" spellCheck={false} value={f.to} onChange={set('to')} autoFocus={!f.to} />}</Field>
          {cc ? <Field label="Copie">{(p) => <Input {...p} autoComplete="off" spellCheck={false} value={f.cc} onChange={set('cc')} />}</Field> : <Button size="sm" variant="ghost" className="justify-self-start" onClick={() => setCc(true)}>Ajouter une copie</Button>}
          <Field label="Objet">{(p) => <Input {...p} value={f.subject} onChange={set('subject')} />}</Field>
          <Field label="Message">{(p) => <Textarea {...p} rows={10} value={f.body} onChange={set('body')} autoFocus={!!f.to} />}</Field>
          <div className="flex justify-end gap-2"><Button busy={send.isPending && send.variables} onClick={() => send.mutate(true)}>Enregistrer le brouillon</Button><Button type="submit" variant="primary" busy={send.isPending && !send.variables}>Envoyer</Button></div>
        </form>)}
    </Dialog>
  );
}

/** Le HTML reçu est isolé : aucun script, aucune requête réseau, aucun accès à UNIRA. */
function Html({ html }: { html: string }) {
  const [images, setImages] = useState(false);
  const csp = `default-src 'none'; style-src 'unsafe-inline'; img-src data:${images ? ' https:' : ''}`;
  const doc = `<!doctype html><meta charset="utf-8"><meta http-equiv="Content-Security-Policy" content="${csp}"><meta name="referrer" content="no-referrer"><base target="_blank"><style>body{margin:16px;font:15px/1.6 Inter,system-ui,sans-serif;color:#111318;background:#fff;overflow-wrap:anywhere}img{max-width:100%;height:auto}</style>${html}`;
  return (
    <div className="grid gap-2">
      {!images && /<img/i.test(html) ? <Button size="sm" className="justify-self-start" onClick={() => setImages(true)}>Afficher les images distantes</Button> : null}
      <iframe title="Contenu de l’e-mail" sandbox="allow-popups allow-popups-to-escape-sandbox" referrerPolicy="no-referrer" srcDoc={doc} className="h-[60dvh] w-full rounded-lg border border-line bg-white" />
    </div>
  );
}

function Thread({ id, back, reply, act }: { id: string; back: () => void; reply: (d: Draft) => void; act: (id: string, set: Partial<MailFlags>) => void }) {
  const { can } = useSession(), { data, error, refetch } = useGet<MailThread>(`/mail/${id}`);
  useSubject({ type: 'email', id, label: 'Cet échange' });
  if (error) return <Failure error={error} retry={() => void refetch()} />;
  if (!data) return <ListSkeleton rows={3} />;
  const m = data.messages.find((x) => x.id === id) ?? data.messages.at(-1)!, last = data.messages.filter((x) => !x.draft).at(-1) ?? m, writable = can('content:write'), me = data.accountLabel.toLowerCase(), link = safeUrl(m.url);
  const quote = `\n\nLe ${fmt(last.sentAt, { dateStyle: 'long', timeStyle: 'short' })}, ${last.fromName || last.fromEmail} a écrit :\n${last.bodyText.split('\n').map((l) => `> ${l}`).join('\n')}`.slice(0, 60_000);
  const re = (p: string) => (new RegExp(`^${p}\\s*:`, 'i').test(last.subject) ? last.subject : `${p}: ${last.subject}`);
  // Répondre à son propre message s'adresse à ses destinataires.
  const toward = last.fromEmail.toLowerCase() === me ? last.to : [last.fromEmail];
  const answer = (all: boolean) => reply({ integrationId: data.integrationId, replyToId: last.id, subject: re('Re'), body: quote, to: toward.join(', '), cc: all ? [...new Set([...last.to, ...last.cc].map((x) => x.toLowerCase()))].filter((x) => x !== me && !toward.some((t) => t.toLowerCase() === x)).join(', ') : '' });
  return (
    <article>
      <div className="sticky top-0 z-10 flex h-12 items-center gap-1 border-b border-line bg-surface px-2">
        <IconButton label="Retour à la liste" className="md:hidden" onClick={back}><ArrowLeft /></IconButton>
        {writable ? <><IconButton label={m.archived ? 'Remettre en réception' : 'Archiver'} onClick={() => act(m.id, { archived: !m.archived })}>{m.archived ? <ArchiveRestore /> : <Archive />}</IconButton><IconButton label={m.read ? 'Marquer non lu' : 'Marquer lu'} onClick={() => act(m.id, { read: !m.read })}>{m.read ? <MailIcon /> : <MailOpen />}</IconButton><IconButton label={m.starred ? 'Retirer des favoris' : 'Ajouter aux favoris'} active={m.starred} onClick={() => act(m.id, { starred: !m.starred })}><Star /></IconButton></> : null}
        {writable && data.canWrite ? <span className="ml-auto flex"><IconButton label="Répondre" onClick={() => answer(false)}><Reply /></IconButton><IconButton label="Répondre à tous" onClick={() => answer(true)}><ReplyAll /></IconButton><IconButton label="Transférer le texte" onClick={() => reply({ integrationId: data.integrationId, to: '', cc: '', subject: re('Tr'), body: quote })}><Forward /></IconButton></span> : null}
      </div>
      <div className="p-5 sm:p-7">
        <h2 className="u-title text-xl break-words">{data.subject || '(sans objet)'}</h2>
        <p className="mt-1 flex flex-wrap items-center gap-2 text-[13px] text-muted">{providerName(data.provider)}, {data.accountLabel}{m.labels.slice(0, 6).map((l) => <Badge key={l}>{l}</Badge>)}</p>
        {data.canWrite ? null : <div className="mt-4"><Notice>Source en lecture seule : réponse et envoi ne sont pas disponibles.</Notice></div>}
        <div className="mt-6 grid gap-4">{data.messages.map((x) => <Message key={x.id} m={x} open={x.id === id || x === last} canWrite={data.canWrite} />)}</div>
        {link ? <a href={link} target="_blank" rel="noopener noreferrer" className="mt-6 inline-flex items-center gap-1.5 text-sm text-muted underline decoration-line-strong underline-offset-4 hover:text-text">{m.draft ? 'Modifier ce brouillon' : 'Ouvrir'} dans {providerName(data.provider)}<ExternalLink className="size-3.5" /></a> : null}
      </div>
    </article>
  );
}
function Message({ m, open, canWrite }: { m: MailFull; open: boolean; canWrite: boolean }) {
  const { tz, org } = useSession(), [html, setHtml] = useState(!m.bodyText.trim());
  return (
    <details open={open} className="group rounded-xl border border-line">
      <summary className="flex cursor-pointer list-none items-baseline gap-3 px-4 py-3 [&::-webkit-details-marker]:hidden"><span className="min-w-0 flex-1"><span className="text-sm font-medium">{m.fromName || m.fromEmail}</span>{m.draft ? <> <Badge accent>Brouillon</Badge></> : null}<span className="block truncate text-[13px] text-muted group-open:whitespace-normal">{m.fromName ? `${m.fromEmail}, ` : ''}à {m.to.join(', ') || 'personne'}{m.cc.length ? `, copie ${m.cc.join(', ')}` : ''}</span></span><time dateTime={m.sentAt} className="font-mono text-[11px] text-faint">{shortDate(m.sentAt, tz)}</time></summary>
      <div className="border-t border-line p-4">
        {m.bodyHtml && m.bodyText.trim() ? <div className="mb-3 flex justify-end"><Button size="sm" variant="ghost" onClick={() => setHtml(!html)}>{html ? 'Texte seul' : 'Mise en forme d’origine'}</Button></div> : null}
        {html && m.bodyHtml ? <Html html={m.bodyHtml} /> : <div className="max-w-3xl text-[15px] leading-relaxed whitespace-pre-wrap break-words">{m.bodyText || m.snippet}</div>}
        {m.attachments.length ? <ul className="mt-4 flex flex-wrap gap-2 border-t border-line pt-4">{m.attachments.map((a, n) => <li key={n}>{canWrite ? <a href={`/api/mail/${m.id}/attachments/${n}?org=${org.id}`} download className="u-tap inline-flex h-9 items-center gap-2 rounded-lg border border-line px-3 text-[13px] hover:bg-hover"><Download className="size-4" /><span className="max-w-56 truncate">{a.name}</span><span className="font-mono text-[11px] text-faint">{size(a.size)}</span></a> : <Badge>{a.name}</Badge>}</li>)}</ul> : null}
      </div>
    </details>
  );
}
