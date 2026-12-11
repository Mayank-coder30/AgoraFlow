import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { BillingInvoice } from '../entities/billing-invoice.entity';

@Injectable()
export class InvoiceRepository {
  constructor(
    @InjectRepository(BillingInvoice)
    private readonly repo: Repository<BillingInvoice>,
  ) {}

  async upsertByStripeInvoiceId(
    data: Partial<BillingInvoice> & {
      organizationId: string;
      stripeInvoiceId: string;
      status: string;
    },
  ): Promise<void> {
    await this.repo
      .createQueryBuilder()
      .insert()
      .into(BillingInvoice)
      .values(data)
      .orUpdate(
        [
          'amount_due',
          'amount_paid',
          'currency',
          'status',
          'hosted_invoice_url',
          'invoice_pdf',
          'period_start',
          'period_end',
          'paid_at',
        ],
        ['stripe_invoice_id'],
      )
      .execute();
  }

  async findByOrg(
    organizationId: string,
    page: number,
    limit: number,
  ): Promise<[BillingInvoice[], number]> {
    return this.repo.findAndCount({
      where: { organizationId },
      order: { createdAt: 'DESC' },
      skip: (page - 1) * limit,
      take: limit,
    });
  }
}
