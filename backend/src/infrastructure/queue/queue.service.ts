import { Injectable, Inject, Logger } from '@nestjs/common';
import { Queue } from 'bullmq';
import { IQueueService, JobOptions } from './queue.interface';

export const ACTIVITY_QUEUE = 'ACTIVITY_QUEUE';
export const NOTIFICATIONS_QUEUE = 'NOTIFICATIONS_QUEUE';
export const GOVERNANCE_QUEUE = 'GOVERNANCE_QUEUE';
export const AI_QUEUE = 'AI_QUEUE';

@Injectable()
export class QueueService implements IQueueService {
  private readonly logger = new Logger(QueueService.name);

  constructor(
    @Inject(ACTIVITY_QUEUE) private readonly activityQueue: Queue,
    @Inject(NOTIFICATIONS_QUEUE) private readonly notificationsQueue: Queue,
    @Inject(GOVERNANCE_QUEUE) private readonly governanceQueue: Queue,
    @Inject(AI_QUEUE) private readonly aiQueue: Queue,
  ) {}

  async addJob<T>(name: string, data: T, opts?: JobOptions): Promise<void> {
    const queue = this.resolveQueue(name);

    await queue.add(name, data, {
      delay: opts?.delay,
      attempts: opts?.attempts ?? 3,
      priority: opts?.priority,
      jobId: opts?.jobId,
      removeOnComplete: 100,
      removeOnFail: 200,
      backoff: {
        type: 'exponential',
        delay: name.startsWith('ai') ? 2000 : 1000,
      },
    });

    this.logger.debug(`Job enqueued: ${name}`);
  }

  private resolveQueue(name: string): Queue {
    if (name.startsWith('notification')) return this.notificationsQueue;
    if (name.startsWith('governance')) return this.governanceQueue;
    if (name.startsWith('ai')) return this.aiQueue;
    return this.activityQueue;
  }
}
