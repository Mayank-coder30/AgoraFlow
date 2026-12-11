import {
  Injectable,
  Inject,
  Logger,
  OnModuleInit,
  OnModuleDestroy,
} from '@nestjs/common';
import { Worker, Queue, Job } from 'bullmq';
import Redis from 'ioredis';
import { REDIS_CLIENT } from '../../redis';
import { GOVERNANCE_QUEUE } from '../queue.service';
import { ProposalsService } from '../../../modules/proposals/services/proposals.service';

export interface GovernanceCloseJobData {
  proposalId?: string;
  organizationId?: string;
}

@Injectable()
export class GovernanceWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(GovernanceWorker.name);
  private worker: Worker;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(GOVERNANCE_QUEUE) private readonly governanceQueue: Queue,
    private readonly proposalsService: ProposalsService,
  ) {}

  async onModuleInit() {
    this.worker = new Worker(
      'governance',
      async (job: Job<GovernanceCloseJobData>) => {
        if (job.name === 'governance:close-voting' && job.data?.proposalId) {
          const closed =
            await this.proposalsService.closeExpiredVotingProposal(
              job.data.proposalId,
            );
          this.logger.debug(
            `Processed close-voting for ${job.data.proposalId} (closed=${closed})`,
          );
          return;
        }

        if (job.name === 'governance:sweep-expired-votes') {
          const count =
            await this.proposalsService.sweepExpiredVotingDeadlines();
          if (count > 0) {
            this.logger.log(
              `Governance sweep closed ${count} expired voting proposal(s)`,
            );
          }
        }
      },
      {
        connection: this.redis,
        prefix: 'bull',
        concurrency: 3,
      },
    );

    this.worker.on('failed', (job, error) => {
      this.logger.error(
        `Governance job ${job?.id} (${job?.name}) failed: ${error.message}`,
      );
    });

    try {
      await this.governanceQueue.add(
        'governance:sweep-expired-votes',
        {},
        {
          jobId: 'governance-sweep-expired-votes',
          repeat: { every: 60_000 },
          removeOnComplete: 10,
          removeOnFail: 50,
        },
      );
    } catch (err: any) {
      this.logger.warn(
        `Could not schedule governance deadline sweep: ${err?.message}`,
      );
    }

    this.logger.log('Governance worker started (concurrency: 3)');
  }

  async onModuleDestroy() {
    if (this.worker) {
      this.logger.log('Shutting down governance worker...');
      await this.worker.close();
      this.logger.log('Governance worker stopped');
    }
  }
}
