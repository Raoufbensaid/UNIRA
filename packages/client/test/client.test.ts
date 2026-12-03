import { afterEach, describe, expect, it, vi } from 'vitest';
import { addDays, connectLive, highlights, innerPath, mondayOf, safeUrl, startOfDay, wallOf, zoned } from '../src';

describe('dates et fuseaux', () => {
  it('convertit l’heure locale, changement d’heure compris', () => {
    expect(zoned('2026-12-02T09:00', 'Europe/Paris').toISOString()).toBe('2026-12-02T08:00:00.000Z');
    expect(zoned('2026-07-02T09:00', 'Europe/Paris').toISOString()).toBe('2026-07-02T07:00:00.000Z');
    expect(startOfDay('2026-03-29', 'Europe/Paris').toISOString()).toBe('2026-03-28T23:00:00.000Z');
    expect(startOfDay('2026-03-30', 'Europe/Paris').toISOString()).toBe('2026-03-29T22:00:00.000Z');
  });
  it('revient à l’heure murale', () => expect(wallOf('2026-12-02T23:30:00Z', 'Europe/Paris')).toEqual({ day: '2026-12-03', time: '00:30' }));
  it('trouve le lundi, dimanche compris', () => { expect(mondayOf('2026-12-06')).toBe('2026-11-30'); expect(addDays('2026-12-31', 1)).toBe('2027-01-01'); });
});
describe('contenu externe', () => {
  it('n’ouvre que http et https', () => { expect(safeUrl('javascript:alert(1)')).toBeUndefined(); expect(safeUrl('https://a.test')).toBe('https://a.test'); });
  it('ne redirige que vers un chemin du site', () => {
    for (const p of [null, '', 'https://mal.test', '//mal.test', '/\\mal.test', '/\t/mal.test', '/\n\\mal.test', '\t//mal.test', 'javascript:alert(1)', 'mail']) expect(innerPath(p)).toBe('/dashboard');
    for (const p of ['/mail?id=1&q=a%20b', '/inbox#x', '/..//mal.test']) expect(new URL(innerPath(p), 'https://unira.test').origin).toBe('https://unira.test');
    expect(innerPath('/mail?id=1')).toBe('/mail?id=1');
  });
  it('sépare les extraits surlignés', () => expect(highlights('a ⟦b⟧ c')).toEqual([{ text: 'a ', hit: false }, { text: 'b', hit: true }, { text: ' c', hit: false }]));
});
describe('temps réel', () => {
  afterEach(() => { vi.useRealTimers(); vi.unstubAllGlobals(); });
  it('demande un nouveau ticket après une coupure et relit tout', async () => {
    vi.useFakeTimers();
    const made: { url: string; onmessage?: (e: { data: string }) => void; onclose?: () => void; close: () => void }[] = [];
    vi.stubGlobal('WebSocket', class { onmessage = undefined; onclose = undefined; close = () => {}; constructor(public url: string) { made.push(this as never); } });
    let n = 0;
    const refresh = vi.fn(), notice = vi.fn(), send = (i: number, m: object) => made[i]!.onmessage!({ data: JSON.stringify(m) });
    const stop = connectLive({ ticket: async () => ({ ticket: `t${++n}`, url: null }), fallbackUrl: 'ws://x/ws', refresh, notice });
    await vi.advanceTimersByTimeAsync(0);
    expect(made[0]!.url).toBe('ws://x/ws?ticket=t1');
    send(0, { type: 'ready' }); expect(refresh).not.toHaveBeenCalled();
    send(0, { type: 'tasks' }); expect(refresh.mock.calls.flat()).toEqual(['tasks', 'dashboard']);
    made[0]!.onclose!();
    await vi.advanceTimersByTimeAsync(5000);
    expect(made[1]!.url).toContain('t2');
    refresh.mockClear(); send(1, { type: 'ready' }); expect(refresh.mock.calls.flat()).toContain('inbox');
    stop(); made[1]!.onclose!();
    await vi.advanceTimersByTimeAsync(120_000);
    expect(made).toHaveLength(2);
  });
});
