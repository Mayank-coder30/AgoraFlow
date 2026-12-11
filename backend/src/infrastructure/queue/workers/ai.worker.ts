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
import {
  AiJobPayload,
  AiOrchestratorService,
} from '../../../modules/ai/services/ai-orchestrator.service';

@Injectable()
export class AiWorker implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AiWorker.name);
  private worker: Worker;

  constructor(
    @Inject(REDIS_CLIENT) private readonly redis: Redis,
    @Inject(forwardRef(() => AiOrchestratorService))
    private readonly aiOrchestrator: AiOrchestratorService,
  ) {}

  onModuleInit() {
    this.worker = new Worker(
      'ai',
      async (job: Job<AiJobPayload>) => {
        const start = Date.now();
        switch (job.name) {
          case 'ai:summarize-proposal':
            await this.aiOrchestrator.processProposalSummary(job.data);
            break;
          case 'ai:comment-sentiment':
            await this.aiOrchestrator.processCommentSentiment(job.data);
            break;
          case 'ai:readiness-brief':
            await this.aiOrchestrator.processReadinessBrief(job.data);
            break;
          case 'ai:suggest-project':
            await this.aiOrchestrator.processProjectSuggestion(job.data);
            break;
          default:
            this.logger.warn(`Unknown AI job name: ${job.name}`);
            return;
        }

        const duration = Date.now() - start;
        this.logger.debug(
          `AI job ${job.id} (${job.name}) completed in ${duration}ms`,
        );
      },
      {
        connection: this.redis,
        prefix: 'bull',
        concurrency: 3,
      },
    );

    this.worker.on('failed', (job, error) => {
      this.logger.error(
        `AI job ${job?.id} (${job?.name}) failed on attempt ${job?.attemptsMade}: ${error.message}`,
      );

      const maxAttempts = job?.opts?.attempts ?? 3;
      if (job && job.attemptsMade >= maxAttempts) {
        void this.aiOrchestrator
          .handlePermanentFailure(job.name, job.data, error.message)
          .catch((err) =>
            this.logger.error(`Failed permanent failure fallback: ${err?.message}`),
          );
      }
    });

    this.logger.log('AI worker started (concurrency: 3)');
  }

  async onModuleDestroy() {
    if (this.worker) {
      this.logger.log('Shutting down AI worker...');
      await this.worker.close();
      this.logger.log('AI worker stopped');
    }
  }
}
