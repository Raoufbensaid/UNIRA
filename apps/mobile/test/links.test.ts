import { beforeEach, describe, expect, it, vi } from 'vitest';

const { push, open } = vi.hoisted(() => ({ push: vi.fn(), open: vi.fn() }));
vi.mock('expo-router', () => ({ router: { push } }));
vi.mock('expo-web-browser', () => ({ openBrowserAsync: open }));
import { nativePath, openHit, openUrl } from '../src/lib/links';

beforeEach(() => { push.mockClear(); open.mockClear(); });
describe('liens de notification', () => {
  it.each([['/inbox?event=1', '/item/1'], ['/mail?id=2', '/mail/2'], ['/calendar?event=3', '/meeting/3'], ['/integrations', '/integrations'], ['/mail', '/inbox'], ['/automations', '/'], ['/chat?channel=C%2F1&source=s', '/chat/C%2F1?source=s']])('%s ouvre %s', (a, b) => expect(nativePath(a)).toBe(b));
  it('ignore une adresse externe ou absente', () => { expect(nativePath('https://evil.test')).toBe('/'); expect(nativePath('//evil.test/inbox?event=1')).toBe('/'); expect(nativePath(null)).toBe('/'); });
});
describe('contenus', () => {
  it('ouvre un e-mail dans l’application, un document chez son fournisseur', () => {
    openHit({ refType: 'email', refId: '9', url: 'https://mail.test' }); expect(push).toHaveBeenCalledWith('/mail/9'); expect(open).not.toHaveBeenCalled();
    openHit({ refType: 'document', refId: '9', url: 'https://doc.test' }); expect(open).toHaveBeenCalledWith('https://doc.test');
  });
  it('refuse un schéma dangereux', () => { openUrl('javascript:alert(1)'); openUrl('intent://x'); expect(open).not.toHaveBeenCalled(); });
});
