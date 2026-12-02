import { expect, test } from 'vitest';
import { can, canAssign, effectivePlan } from '../src/index';
test('RBAC', () => {
  expect(can('GUEST', 'integrations:use')).toBe(false);
  expect(can('ADMIN', 'billing:manage')).toBe(false);
  expect(can('OWNER', 'org:delete')).toBe(true);
  expect(can('HACK' as never, 'org:read')).toBe(false);
});
test('pas d’élévation de privilèges', () => {
  expect(canAssign('ADMIN', 'MEMBER', 'ADMIN')).toBe(false);
  expect(canAssign('ADMIN', 'OWNER', 'GUEST')).toBe(false);
  expect(canAssign('ADMIN', 'MEMBER', 'GUEST')).toBe(true);
  expect(canAssign('MEMBER', 'GUEST', 'GUEST')).toBe(false);
  expect(canAssign('OWNER', 'ADMIN', 'OWNER')).toBe(true);
});
test('plan effectif', () => {
  expect(effectivePlan({ plan: 'team', status: 'canceled' })).toBe('free');
  expect(effectivePlan({ plan: 'team', status: 'active' })).toBe('team');
  expect(effectivePlan(null)).toBe('free');
});
