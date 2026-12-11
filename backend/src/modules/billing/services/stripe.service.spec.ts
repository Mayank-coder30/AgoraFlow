import { ConfigService } from '@nestjs/config';
import { StripeService } from './stripe.service';

describe('StripeService', () => {
  it('boots cleanly without STRIPE_SECRET_KEY and uses local customer placeholder', async () => {
    const configService = {
      get: jest.fn().mockReturnValue(''),
    } as unknown as ConfigService;

    const service = new StripeService(configService);
    const customer = await service.createCustomer('test@example.com', 'Acme', {
      organizationId: 'org-123',
    });

    expect(customer.id).toBe('local_cus_org-123');
    await expect(
      service.createCheckoutSession(customer.id, 'price_123', {
        success: 'http://localhost:3001/s',
        cancel: 'http://localhost:3001/c',
      }),
    ).rejects.toMatchObject({ statusCode: 503 });
  });
});
