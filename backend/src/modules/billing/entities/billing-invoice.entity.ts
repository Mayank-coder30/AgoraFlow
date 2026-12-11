import {
  Column,
  CreateDateColumn,
  Entity,
  Index,
  JoinColumn,
  ManyToOne,
  PrimaryGeneratedColumn,
} from 'typeorm';
import { Organization } from '../../organizations/entities/organization.entity';

@Entity('billing_invoices')
@Index(['organizationId', 'createdAt'])
export class BillingInvoice {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'organization_id', type: 'uuid' })
  organizationId: string;

  @ManyToOne(() => Organization, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'organization_id' })
  organization: Organization;

  @Column({ name: 'stripe_invoice_id', type: 'varchar', length: 120, unique: true })
  stripeInvoiceId: string;

  @Column({ name: 'stripe_subscription_id', type: 'varchar', length: 120, nullable: true })
  stripeSubscriptionId: string | null;

  @Column({ name: 'amount_due', type: 'int', default: 0 })
  amountDue: number;

  @Column({ name: 'amount_paid', type: 'int', default: 0 })
  amountPaid: number;

  @Column({ type: 'varchar', length: 16, default: 'usd' })
  currency: string;

  @Column({ type: 'varchar', length: 32 })
  status: string;

  @Column({ name: 'hosted_invoice_url', type: 'text', nullable: true })
  hostedInvoiceUrl: string | null;

  @Column({ name: 'invoice_pdf', type: 'text', nullable: true })
  invoicePdf: string | null;

  @Column({ name: 'period_start', type: 'timestamptz', nullable: true })
  periodStart: Date | null;

  @Column({ name: 'period_end', type: 'timestamptz', nullable: true })
  periodEnd: Date | null;

  @Column({ name: 'paid_at', type: 'timestamptz', nullable: true })
  paidAt: Date | null;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;
}
