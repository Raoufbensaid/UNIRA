'use client';
import { shortDate, type AiMessage, type AiStatus } from '@unira/client';
import { Button, Empty, Failure, IconButton, ListSkeleton, Loader, Textarea, cx, useToast } from '@unira/ui';
import { ArrowUp, Plus, Trash2 } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { api, useAct, useGet, useSession } from '@/lib/api';
import { AiGate, Cited } from './aside';
import { Page, useUrl } from './page';

type Conversation = { id: string; title: string; updatedAt: string };
const ideas = ['Qu’est-ce qui demande une réponse de ma part ?', 'Quelles décisions ont été prises cette semaine ?', 'Que dois-je savoir avant ma prochaine réunion ?'];
export function AssistantView() {
  const url = useUrl(), { tz } = useSession(), toast = useToast(), id = url.get('c'), status = useGet<AiStatus>('/ai/status').data;
  const list = useGet<Conversation[]>('/ai/conversations');
  const current = useGet<Conversation & { messages: AiMessage[] }>(`/ai/conversations/${id}`, undefined, { enabled: !!id });
  const [text, setText] = useState(''), end = useRef<HTMLDivElement>(null);
  const ask = useAct((question: string) => api<{ conversationId: string; message: AiMessage }>('/ai/ask', { body: { question, conversationId: id ?? undefined } }), { refresh: ['ai'], onSuccess: (r) => { setText(''); url.set({ c: r.conversationId }); } });
  const remove = useAct((c: string) => api(`/ai/conversations/${c}`, { method: 'DELETE' }), { refresh: ['ai'], onSuccess: (_r, c) => { toast('Conversation supprimée'); if (c === id) url.set({ c: null }); } });
  const messages = id ? current.data?.messages ?? [] : [], send = (q: string) => { if (q.trim() && !ask.isPending) ask.mutate(q.trim()); };
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }); }, [messages.length, ask.isPending]);
  return (
    <Page flush title="Assistant" sub={status ? <span>Répond à partir de vos sources et les cite. <span className="font-mono text-xs">{status.usage.used}/{status.usage.limit}</span> demandes ce mois-ci pour l’organisation.</span> : 'Répond à partir de vos sources et les cite.'} actions={<Button onClick={() => url.set({ c: null })}><Plus className="size-4" />Nouvelle conversation</Button>}>
      <div className="flex min-h-0 flex-1 border-t border-line">
        <nav aria-label="Conversations" className="hidden w-72 shrink-0 overflow-y-auto border-r border-line md:block">
          {list.error ? <Failure error={list.error} /> : !list.data ? <ListSkeleton rows={4} /> : !list.data.length ? <p className="p-4 text-sm text-muted">Vos conversations seront listées ici.</p> : <ul className="grid gap-0.5 p-2">{list.data.map((c) => (
            <li key={c.id} className={cx('group flex items-center rounded-lg', c.id === id ? 'bg-hover' : 'hover:bg-hover/60')}><button type="button" aria-current={c.id === id || undefined} onClick={() => url.set({ c: c.id })} className="min-w-0 flex-1 px-3 py-2 text-left"><span className="block truncate text-sm">{c.title}</span><span className="font-mono text-[11px] text-faint">{shortDate(c.updatedAt, tz)}</span></button><IconButton label={`Supprimer : ${c.title}`} className="opacity-0 group-hover:opacity-100 focus-visible:opacity-100" onClick={() => remove.mutate(c.id)}><Trash2 /></IconButton></li>))}</ul>}
        </nav>
        <div className="flex min-w-0 flex-1 flex-col">
          <div className="min-h-0 flex-1 overflow-y-auto"><div className="mx-auto grid max-w-2xl gap-6 px-4 py-6 sm:px-6">
            <AiGate>
              {id && current.error ? <Failure error={current.error} /> : id && !current.data ? <ListSkeleton rows={2} /> : !messages.length && !ask.isPending ? <Empty title="Posez une question sur votre travail"><p>L’assistant lit vos contenus, sans jamais agir à votre place. Vérifiez toujours les sources citées.</p><ul className="mt-4 grid gap-1">{ideas.map((q) => <li key={q}><button type="button" onClick={() => send(q)} className="u-tap -mx-2 rounded-lg px-2 py-1.5 text-left text-text hover:bg-hover">{q}</button></li>)}</ul></Empty> : null}
              {messages.map((m) => (m.role === 'user' ? <p key={m.id} className="max-w-[85%] justify-self-end rounded-xl bg-hover px-4 py-2.5 text-[15px] whitespace-pre-wrap break-words">{m.content}</p> : <Cited key={m.id} text={m.content} sources={m.sources} />))}
              {ask.isPending ? <><p className="max-w-[85%] justify-self-end rounded-xl bg-hover px-4 py-2.5 text-[15px] whitespace-pre-wrap">{ask.variables}</p><Loader className="size-8 text-muted" label="Lecture de vos sources" /></> : null}
            </AiGate>
            <div ref={end} />
          </div></div>
          <form className="border-t border-line p-3" onSubmit={(e) => { e.preventDefault(); send(text); }}><div className="mx-auto flex max-w-2xl items-end gap-2"><Textarea aria-label="Votre question" rows={1} maxLength={4000} className="max-h-40 min-h-10 resize-none [field-sizing:content]" placeholder="Votre question…" value={text} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(text); } }} /><Button type="submit" variant="primary" aria-label="Envoyer la question" busy={ask.isPending} disabled={!status?.configured || !status.consent}>{ask.isPending ? null : <ArrowUp className="size-4" />}</Button></div></form>
        </div>
      </div>
    </Page>
  );
}
