import { Controller, Get, Headers, Post, Req as R, SetMetadata } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { audit, type Runtime } from '@unira/engine';
import { effectivePlan, plans, type PlanId } from '@unira/permissions';
import { checkoutSchema } from '@unira/validation';
import Stripe from 'stripe';
import type { z } from 'zod';
import { CurrentAuth, Guarded, InjectRt, Limit, Org, Perm, Public, ZBody, notFound, refuse, type Auth, type OrgCtx, type Req } from './http';

/** Le prix affiché vient de Stripe. UNIRA n'accorde une offre que sur la foi d'un abonnement lu chez Stripe. */
@ApiTags('Facturation')
@Controller('billing')
@Guarded()
export class BillingController {
  private stripe: Stripe | null;
  constructor(@InjectRt() private rt: Runtime) { this.stripe = rt.config.STRIPE_SECRET_KEY ? new Stripe(rt.config.STRIPE_SECRET_KEY, { maxNetworkRetries: 2, timeout: 20_000 }) : null; }
  private prices = () => { const c = this.rt.config; return { pro: c.STRIPE_PRICE_PRO, team: c.STRIPE_PRICE_TEAM, business: c.STRIPE_PRICE_BUSINESS }; };
  private client() { if (!this.stripe) throw refuse('La facturation n’est pas configurée sur ce serveur.', 409, 'not_configured'); return this.stripe; }

  @Get() @Perm('org:read')
  async get(@Org() o: OrgCtx) {
    const sub = await this.rt.db.subscription.findUnique({ where: { organizationId: o.organizationId } });
    const owner = o.role === 'OWNER';
    const amounts = Object.fromEntries(await Promise.all(Object.entries(this.prices()).map(async ([plan, id]) => {
      if (!this.stripe || !id) return [plan, null];
      const cached = await this.rt.redis.get(`${this.rt.prefix}:price:${id}`);
      if (cached) return [plan, JSON.parse(cached)];
      const p = await this.stripe.prices.retrieve(id).catch(() => null);
      const v = p && { amount: p.unit_amount, currency: p.currency, interval: p.recurring?.interval };
      if (v) await this.rt.redis.set(`${this.rt.prefix}:price:${id}`, JSON.stringify(v), 'EX', 3600);
      return [plan, v];
    })));
    return {
      configured: !!this.stripe, plan: effectivePlan(sub), status: sub?.status ?? 'active', seats: sub?.seats ?? 1, currentPeriodEnd: sub?.currentPeriodEnd ?? null, cancelAtPeriodEnd: sub?.cancelAtPeriodEnd ?? false, hasCustomer: !!sub?.stripeCustomerId,
      plans: Object.entries(plans).map(([id, p]) => ({ id: id as PlanId, ...p, price: amounts[id] ?? null, available: !!this.stripe && !!this.prices()[id as 'pro'] })),
      invoices: owner ? await this.rt.db.invoice.findMany({ where: { organizationId: o.organizationId }, orderBy: { issuedAt: 'desc' }, take: 24 }) : [],
    };
  }
  @Post('checkout') @Perm('billing:manage') @Limit(20, 600)
  async checkout(@Org() o: OrgCtx, @CurrentAuth() a: Auth, @ZBody(checkoutSchema) b: z.infer<typeof checkoutSchema>) {
    const stripe = this.client(), price = this.prices()[b.plan];
    if (!price) throw refuse('Cette offre n’a pas encore de tarif configuré.', 409, 'not_configured');
    let sub = await this.rt.db.subscription.upsert({ where: { organizationId: o.organizationId }, create: { organizationId: o.organizationId }, update: {} });
    if (sub.stripeSubscriptionId && effectivePlan(sub) !== 'free') throw refuse('Changez d’offre depuis le portail de facturation.', 409, 'use_portal');
    if (!sub.stripeCustomerId) {
      const c = await stripe.customers.create({ email: a.user.email, name: o.org.name, metadata: { organizationId: o.organizationId } }, { idempotencyKey: `customer-${o.organizationId}` });
      sub = await this.rt.db.subscription.update({ where: { organizationId: o.organizationId }, data: { stripeCustomerId: c.id } });
    }
    const seats = await this.rt.db.organizationMember.count({ where: { organizationId: o.organizationId } });
    const s = await stripe.checkout.sessions.create({
      mode: 'subscription', customer: sub.stripeCustomerId!, line_items: [{ price, quantity: seats }], subscription_data: { metadata: { organizationId: o.organizationId } },
      success_url: `${this.rt.config.WEB_URL}/settings/billing?checkout=done`, cancel_url: `${this.rt.config.WEB_URL}/settings/billing`,
    });
    await audit(this.rt, { organizationId: o.organizationId, actorId: o.userId, action: 'billing.checkout_opened', metadata: { plan: b.plan } });
    return { url: s.url };
  }
  @Post('portal') @Perm('billing:manage') @Limit(20, 600)
  async portal(@Org() o: OrgCtx) {
    const stripe = this.client(), sub = await this.rt.db.subscription.findUnique({ where: { organizationId: o.organizationId } });
    if (!sub?.stripeCustomerId) throw refuse('Aucun dossier de facturation.', 409);
    return { url: (await stripe.billingPortal.sessions.create({ customer: sub.stripeCustomerId, return_url: `${this.rt.config.WEB_URL}/settings/billing` })).url };
  }

  @Post('webhook') @Public() @SetMetadata('webhook', true) @Limit(1200, 60) @ApiExcludeEndpoint()
  async webhook(@R() req: Req, @Headers('stripe-signature') signature = '') {
    const secret = this.rt.config.STRIPE_WEBHOOK_SECRET;
    if (!this.stripe || !secret || !req.rawBody) throw notFound();
    let event: Stripe.Event;
    try { event = await this.stripe.webhooks.constructEventAsync(req.rawBody, signature, secret); } catch { throw refuse('Signature invalide', 400); }
    const obj = event.data.object as unknown as { id: string; customer?: string | { id: string } | null; object: string };
    const customer = typeof obj.customer === 'string' ? obj.customer : obj.customer?.id;
    const sub = customer ? await this.rt.db.subscription.findUnique({ where: { stripeCustomerId: customer } }) : null;
    if (!sub || !customer) return { received: true };
    // Les événements peuvent arriver en désordre : on relit l'état courant plutôt que de croire le message.
    if (event.type.startsWith('customer.subscription.') || event.type === 'checkout.session.completed') await this.refresh(sub.organizationId, customer);
    if (event.type.startsWith('invoice.') && obj.object === 'invoice') {
      const i = event.data.object as Stripe.Invoice;
      if (i.id && i.status && i.status !== 'draft') {
        const data = { number: i.number, amountDue: i.amount_due, currency: i.currency, status: i.status, hostedUrl: i.hosted_invoice_url ?? null, issuedAt: new Date(i.created * 1000) };
        await this.rt.db.invoice.upsert({ where: { id: i.id }, create: { id: i.id, organizationId: sub.organizationId, ...data }, update: data });
      }
    }
    return { received: true };
  }
  private async refresh(organizationId: string, customer: string) {
    const list = await this.stripe!.subscriptions.list({ customer, status: 'all', limit: 10 });
    const s = list.data.find((x) => ['active', 'trialing', 'past_due'].includes(x.status)) ?? list.data[0];
    const item = s?.items.data[0];
    const plan = Object.entries(this.prices()).find(([, id]) => id && id === item?.price.id)?.[0] ?? 'free';
    await this.rt.db.subscription.update({
      where: { organizationId },
      data: { plan, status: s?.status ?? 'canceled', stripeSubscriptionId: s?.id ?? null, seats: item?.quantity ?? 1, currentPeriodEnd: item ? new Date(item.current_period_end * 1000) : null, cancelAtPeriodEnd: s?.cancel_at_period_end ?? false },
    });
    await audit(this.rt, { organizationId, action: 'billing.subscription_updated', metadata: { plan, status: s?.status } });
  }
}
