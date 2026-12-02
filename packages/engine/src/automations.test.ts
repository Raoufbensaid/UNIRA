import { describe, expect, it } from 'vitest';
import { localTime, matches } from './automations';
import { fuse, type SearchHit } from './search';

describe('conditions d’automatisation', () => {
  const s = { title: 'Facture de mars', actor: 'Paul Martin' };
  it('demande que toutes les conditions soient vraies, sans tenir compte de la casse', () => {
    expect(matches([{ field: 'title', op: 'contains', value: 'FACTURE' }, { field: 'actor', op: 'equals', value: 'paul martin' }], s)).toBe(true);
    expect(matches([{ field: 'title', op: 'contains', value: 'facture' }, { field: 'actor', op: 'equals', value: 'Paul' }], s)).toBe(false);
  });
  it('exclut un mot', () => expect(matches([{ field: 'title', op: 'not_contains', value: 'mars' }], s)).toBe(false));
});
describe('heure locale', () => {
  it('suit le fuseau et change de jour', () => {
    expect(localTime(new Date('2026-12-02T23:30:00Z'), 'Europe/Paris')).toEqual({ time: '00:30', date: '2026-12-03', day: 4 });
    expect(localTime(new Date('2026-12-02T23:30:00Z'), 'America/New_York')).toEqual({ time: '18:30', date: '2026-12-02', day: 3 });
  });
});
describe('fusion des recherches', () => {
  it('place devant un résultat trouvé par les deux méthodes, sans doublon', () => {
    const h = (id: string) => ({ id, score: 0 }) as SearchHit;
    expect(fuse([[h('a'), h('b')], [h('b'), h('c')]], 2).map((x) => x.id)).toEqual(['b', 'a']);
  });
});
