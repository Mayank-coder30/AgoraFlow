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

@Global()
@Module({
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
  ],
  exports: [
    QUEUE_SERVICE,
    ACTIVITY_QUEUE,
    NOTIFICATIONS_QUEUE,
    GOVERNANCE_QUEUE,
    AI_QUEUE,
  ],
})
export class QueueProducerModule {}
