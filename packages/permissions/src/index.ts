export type Role = 'OWNER' | 'ADMIN' | 'MEMBER' | 'GUEST';
export const roles: Role[] = ['OWNER', 'ADMIN', 'MEMBER', 'GUEST'];
export const permissions = [
  'org:read', 'org:update', 'org:delete', 'members:invite', 'members:manage', 'billing:manage',
  'audit:read', 'integrations:use', 'content:write', 'tasks:write', 'automations:write', 'ai:use',
] as const;
export type Permission = (typeof permissions)[number];

const member: Permission[] = ['org:read', 'integrations:use', 'content:write', 'tasks:write', 'automations:write', 'ai:use'];
const admin: Permission[] = [...member, 'org:update', 'members:invite', 'members:manage', 'audit:read'];
const grants: Record<Role, ReadonlySet<Permission>> = {
  OWNER: new Set(permissions),
  ADMIN: new Set(admin),
  MEMBER: new Set(member),
  GUEST: new Set<Permission>(['org:read', 'tasks:write']),
};
export const can = (role: Role, p: Permission) => grants[role]?.has(p) ?? false;

/** Un acteur ne gère que des rôles strictement inférieurs au sien ; seul OWNER nomme un autre OWNER. */
export function canAssign(actor: Role, target: Role, next: Role) {
  if (!can(actor, 'members:manage')) return false;
  if (actor === 'OWNER') return true;
  const rank = (r: Role) => roles.indexOf(r);
  return rank(target) > rank(actor) && rank(next) > rank(actor);
}

export type PlanId = 'free' | 'pro' | 'team' | 'business' | 'enterprise';
export const plans: Record<PlanId, { name: string; seats: number; integrations: number; aiRequests: number; automations: number; summary: string }> = {
  free: { name: 'Free', seats: 2, integrations: 3, aiRequests: 30, automations: 2, summary: 'Pour découvrir UNIRA seul ou à deux.' },
  pro: { name: 'Pro', seats: 2, integrations: 10, aiRequests: 500, automations: 20, summary: 'Pour un usage professionnel individuel.' },
  team: { name: 'Team', seats: 25, integrations: 15, aiRequests: 3000, automations: 100, summary: 'Pour les équipes qui travaillent ensemble.' },
  business: { name: 'Business', seats: 250, integrations: 30, aiRequests: 20000, automations: 500, summary: 'Pour les organisations avec plusieurs équipes.' },
  enterprise: { name: 'Enterprise', seats: 100000, integrations: 1000, aiRequests: 200000, automations: 10000, summary: 'Conditions sur mesure, par contrat.' },
};
/** Un abonnement impayé ou annulé retombe sur les limites Free. */
export function effectivePlan(sub: { plan: string; status: string } | null | undefined): PlanId {
  return sub && ['active', 'trialing', 'past_due'].includes(sub.status) && Object.hasOwn(plans, sub.plan) ? (sub.plan as PlanId) : 'free';
}
