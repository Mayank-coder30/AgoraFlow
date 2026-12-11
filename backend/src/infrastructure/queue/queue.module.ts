import { Module, Global } from '@nestjs/common';
import { Queue } from 'bullmq';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../redis';
import {
  QueueService,
  ACTIVITY_QUEUE,
  NOTIFICATIONS_QUEUE,
  GOVERNANCE_QUEUE,
  AI_QUEUE,
} from './queue.service';
import { QUEUE_SERVICE } from './queue.interface';
import { ActivityWorker } from './workers/activity.worker';
import { GovernanceWorker } from './workers/governance.worker';
import { AiWorker } from './workers/ai.worker';
import { ActivityModule } from '../../modules/activity/activity.module';
import { ProposalsModule } from '../../modules/proposals/proposals.module';
import { AiModule } from '../../modules/ai/ai.module';

@Global()
@Module({
  imports: [ActivityModule, ProposalsModule, AiModule],
  providers: [
    {
      provide: ACTIVITY_QUEUE,
      inject: [REDIS_CLIENT],
      useFactory: (redis: Redis) =>
        new Queue('activity', { connection: redis, prefix: 'bull' }),
    },
    {
      provide: NOTIFICATIONS_QUEUE,
      inject: [REDIS_CLIENT],
      useFactory: (redis: Redis) =>
        new Queue('notifications', { connection: redis, prefix: 'bull' }),
    },
    {
      provide: GOVERNANCE_QUEUE,
      inject: [REDIS_CLIENT],
      useFactory: (redis: Redis) =>
        new Queue('governance', { connection: redis, prefix: 'bull' }),
    },
    {
      provide: AI_QUEUE,
      inject: [REDIS_CLIENT],
      useFactory: (redis: Redis) =>
        new Queue('ai', { connection: redis, prefix: 'bull' }),
    },
    {
      provide: QUEUE_SERVICE,
      useClass: QueueService,
    },
    ActivityWorker,
    GovernanceWorker,
    AiWorker,
  ],
  exports: [QUEUE_SERVICE],
})
export class QueueModule {}
