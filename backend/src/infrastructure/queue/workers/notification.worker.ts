import {
  Injectable,
  Inject,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
  forwardRef,
} from '@nestjs/common';
import { Worker, Job } from 'bullmq';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../../redis';
import { MailService } from '../../../modules/mail/mail.service';
import { NotificationsService } from '../../../modules/notifications/services/notifications.service';
import { MembershipsService } from '../../../modules/organizations/services/memberships.service';
import { OrganizationsService } from '../../../modules/organizations/services/organizations.service';
import { UsersService } from '../../../modules/users/services/users.service';
import { Role } from '../../../shared/enums';

@Injectable()
export class NotificationWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(NotificationWorker.name);
  private worker: Worker;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    private readonly mailService: MailService,
    private readonly notificationsService: NotificationsService,
    @Inject(forwardRef(() => MembershipsService))
    private readonly membershipsService: MembershipsService,
    @Inject(forwardRef(() => OrganizationsService))
    private readonly organizationsService: OrganizationsService,
    private readonly usersService: UsersService,
  ) {}

  onModuleInit() {
    this.worker = new Worker(
      'notifications',
      async (job: Job) => {
        switch (job.name) {
          case 'notification-invoice-failed':
            await this.handleInvoiceFailed(job.data);
            break;
          case 'notification-proposal-email':
            await this.handleProposalEmail(job.data);
            break;
          default:
            this.logger.warn(`Unknown notifications job: ${job.name}`);
        }
      },
      {
        connection: this.redis,
        prefix: 'bull',
        concurrency: 3,
      },
    );

    this.worker.on('failed', (job, err) => {
      this.logger.error(
        `Notification job ${job?.id} (${job?.name}) failed: ${err.message}`,
      );
    });

    this.logger.log('Notification worker started (concurrency: 3)');
  }

  async onModuleDestroy() {
    if (this.worker) {
      await this.worker.close();
      this.logger.log('Notification worker closed');
    }
  }

  private async handleInvoiceFailed(data: {
    organizationId: string;
    invoiceId?: string;
    amountDue?: number;
    currency?: string;
    gracePeriodEndsAt?: string;
  }) {
    const [org, members] = await Promise.all([
      this.organizationsService.findById(data.organizationId),
      this.membershipsService.listOrgMembers(data.organizationId),
    ]);

    const admins = members.filter((m) => m.role === Role.ADMIN);
    if (admins.length === 0) return;

    const graceLabel = data.gracePeriodEndsAt
      ? new Date(data.gracePeriodEndsAt).toLocaleDateString()
      : 'the end of your grace period';
    const amountFormatted =
      typeof data.amountDue === 'number' && data.amountDue > 0
        ? `${(data.amountDue / 100).toFixed(2)} ${(data.currency || 'USD').toUpperCase()}`
        : undefined;

    await Promise.all(
      admins.map(async (admin) => {
        await this.notificationsService.create({
          userId: admin.userId,
          organizationId: data.organizationId,
          type: 'invoice_failed',
          title: 'Subscription payment failed',
          message: `Payment failed for ${org?.name || 'your workspace'}. Update billing before ${graceLabel}.`,
          entityType: 'organization',
          entityId: data.organizationId,
        });

        const user = await this.usersService.findById(admin.userId);
        if (!user?.email) return;

        await this.mailService.sendInvoiceFailedEmail({
          recipientEmail: user.email,
          recipientName: user.firstName,
          organizationName: org?.name || 'your workspace',
          amountFormatted,
          gracePeriodEndFormatted: graceLabel,
        });
      }),
    );
  }

  private async handleProposalEmail(data: {
    organizationId: string;
    recipientUserIds: string[];
    proposalId: string;
    proposalTitle: string;
    headline: string;
    summaryLine: string;
    ctaLabel: string;
    projectId?: string;
  }) {
    if (!data.recipientUserIds?.length) return;
    const org = await this.organizationsService.findById(data.organizationId);
    const orgName = org?.name || 'AgoraFlow Workspace';

    await Promise.all(
      data.recipientUserIds.map(async (userId) => {
        const user = await this.usersService.findById(userId);
        if (!user?.email) return;

        await this.mailService.sendProposalAlertEmail({
          recipientEmail: user.email,
          recipientName: user.firstName,
          organizationName: orgName,
          headline: data.headline,
          proposalTitle: data.proposalTitle,
          summaryLine: data.summaryLine,
          ctaLabel: data.ctaLabel,
          proposalId: data.proposalId,
          projectId: data.projectId,
        });
      }),
    );
  }
}
