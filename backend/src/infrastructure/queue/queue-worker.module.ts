import { Module, forwardRef } from '@nestjs/common';
import { QueueProducerModule } from './queue-producer.module';
import { ActivityWorker } from './workers/activity.worker';
import { GovernanceWorker } from './workers/governance.worker';
import { AiWorker } from './workers/ai.worker';
import { NotificationWorker } from './workers/notification.worker';
import { ActivityModule } from '../../modules/activity/activity.module';
import { ProposalsModule } from '../../modules/proposals/proposals.module';
import { AiModule } from '../../modules/ai/ai.module';
import { NotificationsModule } from '../../modules/notifications/notifications.module';
import { OrganizationsModule } from '../../modules/organizations/organizations.module';
import { UsersModule } from '../../modules/users/users.module';
import { MailModule } from '../../modules/mail/mail.module';

@Module({
  imports: [
    ActivityModule,
    ProposalsModule,
    AiModule,
    NotificationsModule,
    forwardRef(() => OrganizationsModule),
    UsersModule,
    MailModule,
    QueueProducerModule,
  ],
  providers: [ActivityWorker, GovernanceWorker, AiWorker, NotificationWorker],
})
export class QueueWorkerModule {}
