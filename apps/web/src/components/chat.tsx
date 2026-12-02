'use client';
import { fmt, providerName, safeUrl, shortDate, type Channel, type ChatMessage } from '@unira/client';
import { Avatar, Badge, Button, Empty, Failure, IconButton, Input, ListSkeleton, Notice, Tabs, Textarea, cx } from '@unira/ui';
import { ArrowLeft, ExternalLink, Hash, MessageSquareReply, Paperclip, Send, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, useAct, useGet, useList, useSession } from '@/lib/api';
import { useSubject } from './aside';
import { More, Page, Split, useUrl } from './page';
import { ProviderIcon } from './provider-icon';

type Kind = 'all' | 'channel' | 'direct' | 'mentions';
export function ChatView() {
  const url = useUrl(), { tz } = useSession(), [text, setText] = useState(''), kind = (url.get('kind') ?? 'all') as Kind;
  const { data, error, refetch } = useGet<Channel[]>('/chat/channels');
  const current = data?.find((c) => c.channelId === url.get('channel') && c.integrationId === url.get('source'));
  const rows = data?.filter((c) => (kind === 'all' || (kind === 'mentions' ? c.mentions > 0 : c.channelKind === kind)) && `${c.channelName} ${c.author} ${c.text}`.toLowerCase().includes(text.toLowerCase()));
  return (
    <Page flush title="Messagerie" toolbar={<div className="flex flex-wrap gap-2"><Tabs<Kind> label="Conversations" value={kind} onChange={(k) => url.set({ kind: k === 'all' ? null : k })} items={[{ id: 'all', label: 'Toutes' }, { id: 'channel', label: 'Canaux' }, { id: 'direct', label: 'Directs' }, { id: 'mentions', label: 'Mentions', count: data?.filter((c) => c.mentions).length }]} /><Input type="search" aria-label="Filtrer les conversations" placeholder="Filtrer les conversations…" value={text} onChange={(e) => setText(e.target.value)} className="lg:ml-auto lg:w-64" /></div>}>
      <Split label="Conversations" showDetail={!!current} detail={current ? <Conversation key={current.integrationId + current.channelId} c={current} back={() => url.set({ channel: null, source: null, thread: null })} /> : <Empty title="Aucune conversation ouverte">Choisissez un canal ou un échange direct.</Empty>} list={
        error ? <Failure error={error} retry={() => void refetch()} /> : !rows ? <ListSkeleton /> : !rows.length ? <Empty title="Aucune conversation">{data?.length ? 'Aucune conversation ne correspond à ce filtre.' : 'Connectez Slack dans les intégrations pour retrouver vos canaux et messages directs.'}</Empty> : (
          <ul className="divide-y divide-line">{rows.map((c) => (
            <li key={c.integrationId + c.channelId}><button type="button" aria-current={c === current || undefined} onClick={() => url.set({ source: c.integrationId, channel: c.channelId, thread: null }, !current)} className={cx('u-tap flex w-full items-start gap-3 px-4 py-3 text-left', c === current ? 'bg-hover' : 'hover:bg-hover/60')}>
              <ProviderIcon id={c.provider} /><span className="min-w-0 flex-1"><span className="flex items-baseline gap-2"><span className={cx('min-w-0 flex-1 truncate text-sm', c.mentions > 0 && 'font-semibold')}>{c.channelKind === 'channel' ? '#' : ''}{c.channelName}</span><time dateTime={c.sentAt} className="font-mono text-[11px] text-faint">{shortDate(c.sentAt, tz)}</time></span><span className="flex gap-2 text-[13px] text-muted"><span className="min-w-0 flex-1 truncate">{c.author} : {c.text}</span>{c.mentions ? <Badge accent>{c.mentions}<span className="sr-only"> mentions non lues</span></Badge> : null}</span></span>
            </button></li>))}</ul>)} />
    </Page>
  );
}

function Conversation({ c, back }: { c: Channel; back: () => void }) {
  const url = useUrl(), { can, tz } = useSession(), thread = url.get('thread'), [text, setText] = useState(''), end = useRef<HTMLDivElement>(null);
  useSubject({ type: 'channel', id: c.channelId, integrationId: c.integrationId, label: `${c.channelKind === 'channel' ? '#' : ''}${c.channelName}` });
  const list = useList<ChatMessage>('/chat/messages', { integrationId: c.integrationId, channelId: c.channelId, threadId: thread });
  const all = list.data?.pages.flatMap((p) => p.items).toReversed() ?? [];
  // Hors fil ouvert, seules les racines s'affichent, avec leur nombre de réponses.
  const key = (m: ChatMessage) => m.externalId.split(':').at(-1)!, replies = new Map<string, number>();
  for (const m of all) if (m.threadId && m.threadId !== key(m)) replies.set(m.threadId, (replies.get(m.threadId) ?? 0) + 1);
  const known = new Set(all.map(key)), rows = thread ? all : all.filter((m) => !m.threadId || m.threadId === key(m) || !known.has(m.threadId));
  const send = useAct(() => api('/chat/messages', { body: { integrationId: c.integrationId, channelId: c.channelId, threadId: thread ?? undefined, text: text.trim() } }), { refresh: ['chat'], done: `Message envoyé sur ${providerName(c.provider)}`, onSuccess: () => setText('') });
  const latest = all.at(-1)?.id;
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [latest, thread]);
  return (
    <div className="flex min-h-full flex-col">
      <header className="sticky top-0 z-10 flex h-12 shrink-0 items-center gap-2 border-b border-line bg-surface px-3"><IconButton label="Retour aux conversations" className="md:hidden" onClick={back}><ArrowLeft /></IconButton>{c.channelKind === 'channel' ? <Hash className="size-4 text-faint" /> : null}<h2 className="u-title min-w-0 truncate text-[15px]">{c.channelName}</h2><span className="truncate text-[13px] text-faint">{c.accountLabel}</span>{thread ? <span className="ml-auto flex items-center text-[13px] text-muted">Fil de discussion<IconButton label="Fermer le fil" onClick={() => url.set({ thread: null })}><X /></IconButton></span> : null}</header>
      <div className="flex-1 px-4 py-4">
        {list.error ? <Failure error={list.error} /> : list.isPending ? <ListSkeleton rows={4} /> : null}
        <More query={list} />
        <ol className="grid gap-1">{rows.map((m) => { const n = replies.get(key(m)), root = m.threadId ?? key(m); return (
          <li key={m.id} className={cx('group flex gap-3 rounded-lg px-2 py-2 hover:bg-hover/60', m.mentionsMe && 'bg-accent-soft')}><Avatar name={m.author} /><div className="min-w-0 flex-1">
            <p className="flex flex-wrap items-baseline gap-x-2 text-sm"><span className="font-medium">{m.author}</span><time dateTime={m.sentAt} className="font-mono text-[11px] text-faint">{fmt(m.sentAt, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }, tz)}</time>{m.mentionsMe ? <Badge accent>Vous mentionne</Badge> : null}</p>
            <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">{m.text}</p>
            {m.files.map((f, i) => { const u = safeUrl(f.url); return <span key={i} className="mr-3 inline-flex items-center gap-1.5 text-[13px] text-muted"><Paperclip className="size-3.5" />{u ? <a href={u} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">{f.name}</a> : f.name}</span>; })}
            <p className="mt-0.5 flex gap-3 text-[13px] text-muted">{!thread && (n || c.canWrite) ? <button type="button" className="inline-flex items-center gap-1 rounded hover:text-text" onClick={() => url.set({ thread: root })}><MessageSquareReply className="size-3.5" />{n ? `${n} réponse${n > 1 ? 's' : ''}` : 'Ouvrir le fil'}</button> : null}{safeUrl(m.url) ? <a href={safeUrl(m.url)} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 hover:text-text">{providerName(c.provider)}<ExternalLink className="size-3" /></a> : null}</p>
          </div></li>); })}</ol>
        <div ref={end} />
      </div>
      <footer className="sticky bottom-0 border-t border-line bg-surface p-3">
        {!can('content:write') ? <Notice>Votre rôle ne permet pas d’envoyer de message.</Notice> : !c.canWrite ? <Notice>Source en lecture seule : l’envoi n’est pas disponible.</Notice> : (
          <form className="flex items-end gap-2" onSubmit={(e) => { e.preventDefault(); if (text.trim()) send.mutate(); }}><Textarea aria-label={thread ? 'Répondre dans le fil' : 'Écrire un message'} rows={1} className="max-h-40 min-h-10 resize-none [field-sizing:content]" placeholder={thread ? 'Répondre dans le fil' : `Écrire dans ${c.channelName}`} value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); if (text.trim() && !send.isPending) send.mutate(); } }} /><Button type="submit" variant="primary" busy={send.isPending} aria-label="Envoyer le message">{send.isPending ? null : <Send className="size-4" />}</Button></form>)}
      </footer>
    </div>
  );
}
