import type { Catalog, Integration } from '@unira/client';
import { useGet } from './api';

/** Comptes connectés qui acceptent l'écriture pour une capacité. */
export function useWritable(ability: 'mail' | 'calendar') {
  const sources = useGet<Integration[]>('/integrations').data, catalog = useGet<Catalog>('/integrations/catalog').data, able = new Set(catalog?.connectors.filter((c) => c.can[ability]).map((c) => c.id));
  return { ready: !!sources && !!catalog, list: (sources ?? []).filter((s) => s.status === 'CONNECTED' && able.has(s.provider)) };
}
