import { safeUrl } from '@unira/client';
import * as WebBrowser from 'expo-web-browser';
import { router, type Href } from 'expo-router';

/** Traduit un lien interne du serveur (pensé pour le web) vers l'écran mobile équivalent. */
export function nativePath(link: string | null | undefined): Href {
  if (!link || !/^\/(?!\/)/.test(link)) return '/';
  const u = new URL(link, 'https://unira.invalid'), id = u.searchParams.get('event') ?? u.searchParams.get('id');
  if (u.pathname === '/inbox') return id ? `/item/${id}` : '/inbox';
  if (u.pathname === '/mail') return id ? `/mail/${id}` : '/inbox';
  if (u.pathname === '/calendar') return id ? `/meeting/${id}` : '/calendar';
  if (u.pathname === '/chat') { const c = u.searchParams.get('channel'); return c ? `/chat/${encodeURIComponent(c)}?source=${u.searchParams.get('source') ?? ''}` : '/chat'; }
  if (u.pathname === '/integrations') return '/integrations';
  return '/';
}
export const refHref = (type: string | null, id: string | null): Href | null => (!id ? null : type === 'email' ? `/mail/${id}` : type === 'calendar' ? `/meeting/${id}` : null);
export function openUrl(url: string | null | undefined) { const u = safeUrl(url); if (u) void WebBrowser.openBrowserAsync(u); }
export function openHit(h: { refType: string; refId: string; url: string | null }) { const to = refHref(h.refType, h.refId); if (to) router.push(to); else openUrl(h.url); }
