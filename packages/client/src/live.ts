const families: Record<string, string[]> = { inbox: ['inbox', 'dashboard', 'mail', 'chat', 'calendar', 'documents'], sync: ['integrations', 'dashboard'], notification: ['notifications'], tasks: ['tasks', 'dashboard'] };
export interface LiveOptions {
  /** Ticket à usage unique, demandé à l'API avant chaque connexion. */
  ticket: () => Promise<{ ticket: string; url: string | null }>;
  fallbackUrl: string;
  /** Familles de données à relire. */
  refresh: (family: string) => void;
  notice: (title: string) => void;
}
/** Signaux en direct, avec reconnexion progressive. Renvoie la fonction d'arrêt. */
export function connectLive(o: LiveOptions) {
  let ws: WebSocket | undefined, stop = false, timer: ReturnType<typeof setTimeout>, wait = 2000, lost = false;
  const again = () => { lost = true; if (!stop) timer = setTimeout(() => void open(), (wait = Math.min(wait * 2, 60_000))); };
  const open = async () => {
    try {
      const { ticket, url } = await o.ticket();
      if (stop) return;
      ws = new WebSocket(`${url ?? o.fallbackUrl}?ticket=${ticket}`);
      ws.onmessage = (e) => {
        const m = JSON.parse(e.data as string) as { type: string; data?: { title?: string } };
        // Après une coupure, des signaux ont pu être manqués : tout est relu.
        if (m.type === 'ready') { wait = 2000; if (lost) for (const f of new Set(Object.values(families).flat())) o.refresh(f); lost = false; return; }
        if (m.type === 'notification' && m.data?.title) o.notice(m.data.title);
        for (const f of families[m.type] ?? []) o.refresh(f);
      };
      ws.onclose = again;
    } catch { again(); }
  };
  void open();
  return () => { stop = true; clearTimeout(timer); ws?.close(); };
}
