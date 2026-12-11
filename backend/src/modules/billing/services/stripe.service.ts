import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { randomUUID } from 'crypto';
import Stripe from 'stripe';
import { IBillingProvider } from '../interfaces/billing-provider.interface';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';

@Injectable()
export class StripeService implements IBillingProvider {
  private readonly logger = new Logger(StripeService.name);
  private readonly stripe: InstanceType<typeof Stripe> | null = null;
  private readonly webhookSecret: string;

  constructor(private readonly configService: ConfigService) {
    const secretKey = this.configService
      .get<string>('billing.stripeSecretKey', '')
      .trim();
    this.webhookSecret = this.configService.get<string>(
      'billing.stripeWebhookSecret',
      '',
    );

    if (secretKey) {
      this.stripe = new Stripe(secretKey);
    } else {
      this.logger.warn(
        'STRIPE_SECRET_KEY not configured — Stripe checkout/webhooks disabled; using local customer placeholders for free plan',
      );
    }
  }

  private requireStripe(): InstanceType<typeof Stripe> {
    if (!this.stripe) {
      throw new AppError(
        ErrorCodes.BILLING_NOT_CONFIGURED,
        'Stripe billing is not configured on this server',
        503,
      );
    }
    return this.stripe;
  }

  isConfigured(): boolean {
    return this.stripe !== null;
  }

  async createCustomer(
    email: string,
    name: string,
    metadata: Record<string, string>,
  ): Promise<{ id: string }> {
    if (!this.stripe) {
      const placeholderId = `local_cus_${metadata.organizationId || randomUUID()}`;
      this.logger.debug(
        `Stripe disabled — generated local customer id ${placeholderId}`,
      );
      return { id: placeholderId };
    }

    const customer = await this.stripe.customers.create({
      email,
      name,
      metadata,
    });
    this.logger.log(`Stripe customer created: ${customer.id}`);
    return { id: customer.id };
  }

  async createCheckoutSession(
    customerId: string,
    priceId: string,
    urls: { success: string; cancel: string },
  ): Promise<{ url: string }> {
    const stripe = this.requireStripe();
    const session = await stripe.checkout.sessions.create({
      customer: customerId,
      mode: 'subscription',
      line_items: [{ price: priceId, quantity: 1 }],
      success_url: urls.success,
      cancel_url: urls.cancel,
    });
    return { url: session.url! };
  }

  async createPortalSession(
    customerId: string,
    returnUrl: string,
  ): Promise<{ url: string }> {
    const stripe = this.requireStripe();
    const session = await stripe.billingPortal.sessions.create({
      customer: customerId,
      return_url: returnUrl,
    });
    return { url: session.url };
  }

  constructWebhookEvent(rawBody: Buffer, signature: string): any {
    const stripe = this.requireStripe();
    return stripe.webhooks.constructEvent(
      rawBody,
      signature,
      this.webhookSecret,
    );
  }

  async fetchSubscription(subscriptionId: string): Promise<any> {
    const stripe = this.requireStripe();
    return stripe.subscriptions.retrieve(subscriptionId);
  }
}
