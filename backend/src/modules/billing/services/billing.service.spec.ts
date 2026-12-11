import { EventEmitter2 } from '@nestjs/event-emitter';
import { BillingService } from './billing.service';
import { EventType } from '../../../shared/enums';
import { PLAN_FREE, PLAN_PRO } from '../../../shared/constants';

describe('BillingService (Webhooks & Billing History)', () => {
  let subscriptionService: {
    ensureBillingExists: jest.Mock;
    getSubscription: jest.Mock;
    getSubscriptionByStripeCustomerId: jest.Mock;
    updateSubscription: jest.Mock;
    createFreeSubscription: jest.Mock;
    invalidateEntitlements: jest.Mock;
  };
  let stripeService: {
    isConfigured: jest.Mock;
    createCustomer: jest.Mock;
    createCheckoutSession: jest.Mock;
    createPortalSession: jest.Mock;
    fetchSubscription: jest.Mock;
  };
  let usageService: {
    getOrCreateUsage: jest.Mock;
    incrementMembers: jest.Mock;
    reconcile: jest.Mock;
  };
  let webhookRepository: {
    isProcessed: jest.Mock;
    markProcessed: jest.Mock;
  };
  let planRepository: Record<string, jest.Mock>;
  let invoiceRepository: {
    upsertByStripeInvoiceId: jest.Mock;
    findByOrg: jest.Mock;
  };
  let configService: { get: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let service: BillingService;

  beforeEach(() => {
    subscriptionService = {
      ensureBillingExists: jest.fn(),
      getSubscription: jest.fn(),
      getSubscriptionByStripeCustomerId: jest.fn(async () => ({
        id: 'sub-1',
        organizationId: 'org-1',
        planId: PLAN_PRO,
        status: 'past_due',
        gracePeriodEndsAt: new Date(),
      })),
      updateSubscription: jest.fn(async () => undefined),
      createFreeSubscription: jest.fn(async () => undefined),
      invalidateEntitlements: jest.fn(async () => undefined),
    };
    stripeService = {
      isConfigured: jest.fn(() => true),
      createCustomer: jest.fn(async () => ({ id: 'cus_1' })),
      createCheckoutSession: jest.fn(),
      createPortalSession: jest.fn(),
      fetchSubscription: jest.fn(),
    };
    usageService = {
      getOrCreateUsage: jest.fn(),
      incrementMembers: jest.fn(),
      reconcile: jest.fn(async () => undefined),
    };
    webhookRepository = {
      isProcessed: jest.fn(async () => false),
      markProcessed: jest.fn(async () => undefined),
    };
    planRepository = {};
    invoiceRepository = {
      upsertByStripeInvoiceId: jest.fn(async () => undefined),
      findByOrg: jest.fn(async () => [[{ id: 'inv-1', status: 'paid' }], 1]),
    };
    configService = { get: jest.fn(() => 'http://localhost:3001') };
    eventEmitter = { emit: jest.fn() };

    service = new BillingService(
      subscriptionService as any,
      stripeService as any,
      usageService as any,
      webhookRepository as any,
      planRepository as any,
      invoiceRepository as any,
      configService as any,
      eventEmitter as unknown as EventEmitter2,
    );
  });

  it('skips duplicate Stripe webhook events safely', async () => {
    webhookRepository.isProcessed.mockResolvedValue(true);

    await service.handleWebhookEvent({
      id: 'evt_dup',
      type: 'invoice.paid',
      data: { object: { customer: 'cus_1' } },
    });

    expect(invoiceRepository.upsertByStripeInvoiceId).not.toHaveBeenCalled();
    expect(webhookRepository.markProcessed).not.toHaveBeenCalled();
  });

  it('records paid invoices and restores past_due subscriptions on invoice.paid', async () => {
    await service.handleWebhookEvent({
      id: 'evt_paid_1',
      type: 'invoice.paid',
      data: {
        object: {
          id: 'in_123',
          customer: 'cus_1',
          subscription: 'sub_stripe_1',
          amount_due: 2900,
          amount_paid: 2900,
          currency: 'usd',
          status: 'paid',
          hosted_invoice_url: 'https://invoice.stripe.com/i/123',
        },
      },
    });

    expect(invoiceRepository.upsertByStripeInvoiceId).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        stripeInvoiceId: 'in_123',
        amountPaid: 2900,
        status: 'paid',
      }),
    );
    expect(subscriptionService.updateSubscription).toHaveBeenCalledWith('org-1', {
      status: 'active',
      gracePeriodEndsAt: null,
    });
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.INVOICE_PAID,
      expect.objectContaining({ organizationId: 'org-1' }),
    );
    expect(webhookRepository.markProcessed).toHaveBeenCalledWith(
      'evt_paid_1',
      'invoice.paid',
    );
  });

  it('records failed invoices, applies grace period, and emits INVOICE_FAILED', async () => {
    subscriptionService.getSubscriptionByStripeCustomerId.mockResolvedValue({
      id: 'sub-1',
      organizationId: 'org-1',
      planId: PLAN_FREE,
      status: 'active',
      gracePeriodEndsAt: null,
    });

    await service.handleWebhookEvent({
      id: 'evt_fail_1',
      type: 'invoice.payment_failed',
      data: {
        object: {
          id: 'in_fail_1',
          customer: 'cus_1',
          amount_due: 2900,
          currency: 'usd',
          status: 'open',
        },
      },
    });

    expect(invoiceRepository.upsertByStripeInvoiceId).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        stripeInvoiceId: 'in_fail_1',
        status: 'open',
      }),
    );
    expect(subscriptionService.updateSubscription).toHaveBeenCalledWith(
      'org-1',
      expect.objectContaining({ status: 'past_due' }),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.INVOICE_FAILED,
      expect.objectContaining({ organizationId: 'org-1' }),
    );
  });

  it('returns existing subscription without re-initializing when present', async () => {
    const existingSub = {
      id: 'sub-existing',
      organizationId: 'org-1',
      planId: PLAN_FREE,
      status: 'active',
    };
    subscriptionService.ensureBillingExists.mockResolvedValue(existingSub);

    const result = await service.getOrInitializeSubscription('org-1');

    expect(result).toBe(existingSub);
    expect(subscriptionService.createFreeSubscription).not.toHaveBeenCalled();
    expect(usageService.reconcile).not.toHaveBeenCalled();
  });

  it('self-heals missing subscription by provisioning Free plan and reconciling usage', async () => {
    const provisionedSub = {
      id: 'sub-new',
      organizationId: 'org-legacy',
      planId: PLAN_FREE,
      status: 'active',
      stripeCustomerId: 'cus_1',
    };
    subscriptionService.ensureBillingExists.mockResolvedValue(null);
    subscriptionService.getSubscription.mockResolvedValue(provisionedSub);

    const result = await service.getOrInitializeSubscription('org-legacy');

    expect(stripeService.createCustomer).toHaveBeenCalledWith(
      'billing@agoraflow.local',
      'Organization org-lega',
      { organizationId: 'org-legacy' },
    );
    expect(subscriptionService.createFreeSubscription).toHaveBeenCalledWith(
      'org-legacy',
      'cus_1',
    );
    expect(usageService.getOrCreateUsage).toHaveBeenCalledWith('org-legacy');
    expect(usageService.reconcile).toHaveBeenCalledWith('org-legacy');
    expect(subscriptionService.invalidateEntitlements).toHaveBeenCalledWith(
      'org-legacy',
    );
    expect(result).toBe(provisionedSub);
  });
});
