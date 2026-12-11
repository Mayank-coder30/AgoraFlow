import { Inject, Injectable, Logger, Optional, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityManager } from 'typeorm';
import { AiSuggestionsRepository } from '../repositories/ai-suggestions.repository';
import { AiPromptService } from './ai-prompt.service';
import { GeminiClientService } from './gemini-client.service';
import {
  CommentSentimentSchema,
  ExecutiveAnalyticsReportOutput,
  ExecutiveAnalyticsReportSchema,
  ProjectBreakdownSchema,
  ProposalSummaryCategorySchema,
  ReadinessBriefSchema,
} from '../schemas/ai-outputs.schema';
import { ProposalsService } from '../../proposals/services/proposals.service';
import { CommentsService } from '../../comments/services/comments.service';
import { VotingService } from '../../voting/services/voting.service';
import { ProjectsService } from '../../projects/services/projects.service';
import { SubscriptionService } from '../../billing/services/subscription.service';
import { UsageService } from '../../billing/services/usage.service';
import { QUEUE_SERVICE, IQueueService } from '../../../infrastructure/queue';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import {
  AiSuggestionStatus,
  AiSuggestionType,
  CommentSentiment,
  EventType,
  GovernanceEventType,
  ProposalAiStatus,
  ProposalStage,
  Role,
} from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

export interface AiJobPayload {
  organizationId: string;
  proposalId: string;
  commentId?: string;
  triggeredBy: string;
}

@Injectable()
export class AiOrchestratorService {
  private readonly logger = new Logger(AiOrchestratorService.name);

  constructor(
    private readonly suggestionsRepository: AiSuggestionsRepository,
    private readonly promptService: AiPromptService,
    private readonly geminiClient: GeminiClientService,
    @Inject(forwardRef(() => ProposalsService))
    private readonly proposalsService: ProposalsService,
    @Inject(forwardRef(() => CommentsService))
    private readonly commentsService: CommentsService,
    @Inject(forwardRef(() => VotingService))
    private readonly votingService: VotingService,
    @Inject(forwardRef(() => ProjectsService))
    private readonly projectsService: ProjectsService,
    @Inject(forwardRef(() => SubscriptionService))
    private readonly subscriptionService: SubscriptionService,
    @Inject(forwardRef(() => UsageService))
    private readonly usageService: UsageService,
    private readonly eventEmitter: EventEmitter2,
    @Optional()
    @Inject(QUEUE_SERVICE)
    private readonly queueService?: IQueueService,
  ) {}

  async getSuggestionsForProposal(
    proposalId: string,
    organizationId: string,
    userId: string,
    role: string,
  ) {
    const [{ proposal }, suggestions, entitlements] = await Promise.all([
      this.proposalsService.findAccessibleForUser(
        proposalId,
        organizationId,
        userId,
        role,
      ),
      this.suggestionsRepository.findByProposalAndOrg(
        proposalId,
        organizationId,
      ),
      this.subscriptionService.getEntitlements(organizationId),
    ]);

    const readinessBrief =
      suggestions.find(
        (s) =>
          s.suggestionType === AiSuggestionType.READINESS_BRIEF &&
          s.status !== AiSuggestionStatus.SUPERSEDED,
      ) ?? null;

    const projectBreakdown =
      suggestions.find(
        (s) =>
          s.suggestionType === AiSuggestionType.PROJECT_BREAKDOWN &&
          s.status !== AiSuggestionStatus.SUPERSEDED,
      ) ?? null;

    return {
      proposalId: proposal.id,
      aiConfigured: this.geminiClient.isConfigured(),
      aiStatus: proposal.aiStatus,
      aiSummary: proposal.aiSummary,
      aiCategory: proposal.aiCategory,
      readinessBrief,
      projectBreakdown,
      quota: {
        used: entitlements.usage.aiJobsMonthly,
        limit: entitlements.maxAiJobsMonthly,
      },
    };
  }

  async enqueueProposalAnalysis(
    organizationId: string,
    proposalId: string,
    userId: string,
    role: string,
    isManual = false,
  ) {
    const { proposal } = await this.proposalsService.findAccessibleForUser(
      proposalId,
      organizationId,
      userId,
      role,
    );

    if (proposal.stage === ProposalStage.DRAFT) {
      throw new AppError(
        ErrorCodes.INVALID_STAGE_TRANSITION,
        'Submit the proposal before running AI analysis',
        409,
      );
    }

    if (isManual && !this.geminiClient.isConfigured()) {
      throw new AppError(
        ErrorCodes.AI_NOT_CONFIGURED,
        'Gemini AI is not configured on this server',
        503,
      );
    }

    const allowed = await this.consumeAiQuota(organizationId, isManual);
    if (!allowed) return { queued: false };

    await this.proposalsService.updateAiAnalysis(proposalId, organizationId, {
      aiStatus: ProposalAiStatus.PENDING,
    });

    await this.enqueueJob(
      'ai:summarize-proposal',
      { organizationId, proposalId, triggeredBy: userId },
      `ai-summary-${proposalId}-${Date.now()}`,
    );

    return { queued: true, jobType: 'summarize-proposal' };
  }

  async enqueueReadinessBrief(
    organizationId: string,
    proposalId: string,
    userId: string,
    role: string,
    isManual = false,
  ) {
    await this.proposalsService.findAccessibleForUser(
      proposalId,
      organizationId,
      userId,
      role,
    );

    if (isManual && !this.geminiClient.isConfigured()) {
      throw new AppError(
        ErrorCodes.AI_NOT_CONFIGURED,
        'Gemini AI is not configured on this server',
        503,
      );
    }

    const allowed = await this.consumeAiQuota(organizationId, isManual);
    if (!allowed) return { queued: false };

    await this.enqueueJob(
      'ai:readiness-brief',
      { organizationId, proposalId, triggeredBy: userId },
      `ai-readiness-${proposalId}-${Date.now()}`,
    );

    return { queued: true, jobType: 'readiness-brief' };
  }

  async enqueueProjectSuggestion(
    organizationId: string,
    proposalId: string,
    userId: string,
    role: string,
    isManual = false,
  ) {
    const { proposal } = await this.proposalsService.findAccessibleForUser(
      proposalId,
      organizationId,
      userId,
      role,
    );

    if (proposal.stage !== ProposalStage.APPROVED) {
      throw new AppError(
        ErrorCodes.INVALID_STAGE_TRANSITION,
        'Project breakdown suggestions are only available once a proposal is approved',
        409,
      );
    }

    if (isManual && !this.geminiClient.isConfigured()) {
      throw new AppError(
        ErrorCodes.AI_NOT_CONFIGURED,
        'Gemini AI is not configured on this server',
        503,
      );
    }

    const allowed = await this.consumeAiQuota(organizationId, isManual);
    if (!allowed) return { queued: false };

    await this.enqueueJob(
      'ai:suggest-project',
      { organizationId, proposalId, triggeredBy: userId },
      `ai-project-${proposalId}-${Date.now()}`,
    );

    return { queued: true, jobType: 'suggest-project' };
  }

  async enqueueAutoProposalSummary(
    organizationId: string,
    proposalId: string,
    triggeredBy: string,
  ): Promise<void> {
    if (!this.geminiClient.isConfigured()) {
      await this.proposalsService.updateAiAnalysis(proposalId, organizationId, {
        aiStatus: ProposalAiStatus.FAILED,
      });
      return;
    }

    const allowed = await this.consumeAiQuota(organizationId, false);
    if (!allowed) return;

    await this.enqueueJob('ai:summarize-proposal', {
      organizationId,
      proposalId,
      triggeredBy,
    });
  }

  async enqueueAutoCommentSentiment(
    organizationId: string,
    proposalId: string,
    commentId: string,
    triggeredBy: string,
  ): Promise<void> {
    if (!this.geminiClient.isConfigured()) {
      await this.commentsService.updateCommentSentiment(
        commentId,
        organizationId,
        CommentSentiment.UNCATEGORIZED,
      );
      return;
    }

    const allowed = await this.consumeAiQuota(organizationId, false);
    if (!allowed) {
      await this.commentsService.updateCommentSentiment(
        commentId,
        organizationId,
        CommentSentiment.UNCATEGORIZED,
      );
      return;
    }

    await this.enqueueJob('ai:comment-sentiment', {
      organizationId,
      proposalId,
      commentId,
      triggeredBy,
    });
  }

  async enqueueAutoReadinessBrief(
    organizationId: string,
    proposalId: string,
    triggeredBy: string,
  ): Promise<void> {
    if (!this.geminiClient.isConfigured()) return;
    const allowed = await this.consumeAiQuota(organizationId, false);
    if (!allowed) return;

    await this.enqueueJob('ai:readiness-brief', {
      organizationId,
      proposalId,
      triggeredBy,
    });
  }

  async enqueueAutoProjectSuggestion(
    organizationId: string,
    proposalId: string,
    triggeredBy: string,
  ): Promise<void> {
    if (!this.geminiClient.isConfigured()) return;
    const allowed = await this.consumeAiQuota(organizationId, false);
    if (!allowed) return;

    await this.enqueueJob('ai:suggest-project', {
      organizationId,
      proposalId,
      triggeredBy,
    });
  }

  async dismissSuggestion(
    suggestionId: string,
    proposalId: string,
    organizationId: string,
    userId: string,
    role: string,
  ) {
    if (role !== Role.ADMIN) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_PERMISSION,
        'Only administrators can dismiss AI suggestions',
        403,
      );
    }

    const { proposal } = await this.proposalsService.findAccessibleForUser(
      proposalId,
      organizationId,
      userId,
      role,
    );

    const existing = await this.suggestionsRepository.findByIdAndProposalAndOrg(
      suggestionId,
      proposalId,
      organizationId,
    );
    if (!existing) {
      throw new AppError(
        ErrorCodes.AI_SUGGESTION_NOT_FOUND,
        'AI suggestion not found',
        404,
      );
    }

    await this.suggestionsRepository.updateStatus(
      suggestionId,
      organizationId,
      AiSuggestionStatus.DISMISSED,
    );

    this.eventEmitter.emit(EventType.AI_SUGGESTION_GENERATED, {
      type: EventType.AI_SUGGESTION_GENERATED,
      payload: {
        entityId: proposalId,
        proposalId,
        suggestionId,
        suggestionType: existing.suggestionType,
        status: AiSuggestionStatus.DISMISSED,
        subgroupId: proposal.subgroupId,
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return { message: 'AI suggestion dismissed' };
  }

  /**
   * Transactional helper invoked by ProposalsService.convertToProject once
   * a human confirms a project breakdown suggestion and converts it.
   */
  async markSuggestionAccepted(
    data: {
      suggestionId: string;
      proposalId: string;
      organizationId: string;
      confirmedBy: string;
      createdProjectId: string;
    },
    manager: EntityManager,
  ): Promise<void> {
    const updated = await this.suggestionsRepository.markAccepted(
      {
        id: data.suggestionId,
        proposalId: data.proposalId,
        organizationId: data.organizationId,
        confirmedBy: data.confirmedBy,
        createdProjectId: data.createdProjectId,
      },
      manager,
    );

    if (!updated) {
      throw new AppError(
        ErrorCodes.AI_SUGGESTION_NOT_FOUND,
        'AI suggestion not found',
        404,
      );
    }
  }

  async generateAnalyticsReport(
    organizationId: string,
    input: {
      windowDays: number;
      overview: Record<string, unknown>;
      projects: Array<Record<string, unknown>>;
      governance: Record<string, unknown>;
      participation: Record<string, unknown>;
    },
  ): Promise<{
    data: ExecutiveAnalyticsReportOutput;
    model: string;
    promptTokens: number;
    completionTokens: number;
  }> {
    if (!this.geminiClient.isConfigured()) {
      throw new AppError(
        ErrorCodes.AI_NOT_CONFIGURED,
        'Gemini AI is not configured on this server',
        503,
      );
    }

    await this.consumeAiQuota(organizationId, true);

    const prompt = this.promptService.buildAnalyticsReportPrompt(input);
    return this.geminiClient.generateStructured(
      prompt,
      ExecutiveAnalyticsReportSchema,
    );
  }

  isAiConfigured(): boolean {
    return this.geminiClient.isConfigured();
  }

  async processProposalSummary(data: AiJobPayload): Promise<void> {
    const proposal = await this.proposalsService.getProposalForAi(
      data.proposalId,
      data.organizationId,
    );
    if (!proposal || proposal.stage === ProposalStage.DRAFT) return;

    await this.proposalsService.updateAiAnalysis(
      proposal.id,
      data.organizationId,
      { aiStatus: ProposalAiStatus.PROCESSING },
    );

    const prompt = this.promptService.buildProposalSummaryPrompt({
      title: proposal.title,
      description: proposal.description,
      problemStatement: proposal.problemStatement,
      expectedBenefits: proposal.expectedBenefits,
    });

    const result = await this.geminiClient.generateStructured(
      prompt,
      ProposalSummaryCategorySchema,
    );

    await this.proposalsService.updateAiAnalysis(
      proposal.id,
      data.organizationId,
      {
        aiSummary: result.data.summary,
        aiCategory: result.data.category,
        aiStatus: ProposalAiStatus.COMPLETED,
      },
    );

    await this.proposalsService.recordGovernanceEvent(
      data.organizationId,
      proposal.id,
      null,
      GovernanceEventType.AI_ANALYSIS_COMPLETED,
      {
        workflow: 'summary',
        category: result.data.category,
        model: result.model,
        promptTokens: result.promptTokens,
        completionTokens: result.completionTokens,
      },
    );

    this.eventEmitter.emit(EventType.AI_ANALYSIS_COMPLETED, {
      type: EventType.AI_ANALYSIS_COMPLETED,
      payload: {
        entityId: proposal.id,
        proposalId: proposal.id,
        workflow: 'summary',
        aiCategory: result.data.category,
        subgroupId: proposal.subgroupId,
      },
      occurredAt: new Date(),
      organizationId: data.organizationId,
      triggeredBy: data.triggeredBy || proposal.creatorId,
    } satisfies DomainEvent);
  }

  async processCommentSentiment(data: AiJobPayload): Promise<void> {
    if (!data.commentId) return;

    const comment = await this.commentsService.getCommentForAi(
      data.commentId,
      data.proposalId,
      data.organizationId,
    );
    if (!comment) return;

    const prompt = this.promptService.buildCommentSentimentPrompt(comment.content);
    const result = await this.geminiClient.generateStructured(
      prompt,
      CommentSentimentSchema,
    );

    const sentiment = result.data.sentiment as CommentSentiment;
    await this.commentsService.updateCommentSentiment(
      comment.id,
      data.organizationId,
      sentiment,
    );

    this.eventEmitter.emit(EventType.COMMENT_SENTIMENT_UPDATED, {
      type: EventType.COMMENT_SENTIMENT_UPDATED,
      payload: {
        entityId: comment.id,
        commentId: comment.id,
        proposalId: data.proposalId,
        sentiment,
      },
      occurredAt: new Date(),
      organizationId: data.organizationId,
      triggeredBy: data.triggeredBy,
    } satisfies DomainEvent);
  }

  async processReadinessBrief(data: AiJobPayload): Promise<void> {
    const proposal = await this.proposalsService.getProposalForAi(
      data.proposalId,
      data.organizationId,
    );
    if (!proposal || proposal.stage === ProposalStage.DRAFT) return;

    const [comments, votes] = await Promise.all([
      this.commentsService.listRecentContentsForAi(
        proposal.id,
        data.organizationId,
        100,
      ),
      this.votingService.getTallyForAi(proposal.id, data.organizationId),
    ]);

    const prompt = this.promptService.buildReadinessBriefPrompt({
      title: proposal.title,
      description: proposal.description,
      problemStatement: proposal.problemStatement,
      expectedBenefits: proposal.expectedBenefits,
      votes,
      comments,
    });

    const result = await this.geminiClient.generateStructured(
      prompt,
      ReadinessBriefSchema,
    );

    const saved = await this.suggestionsRepository.saveNewSuggestion({
      organizationId: data.organizationId,
      proposalId: proposal.id,
      suggestionType: AiSuggestionType.READINESS_BRIEF,
      payload: result.data,
      model: result.model,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
    });

    await this.proposalsService.recordGovernanceEvent(
      data.organizationId,
      proposal.id,
      null,
      GovernanceEventType.AI_ANALYSIS_COMPLETED,
      {
        workflow: 'readiness_brief',
        suggestionId: saved.id,
        riskLevel: result.data.riskLevel,
      },
    );

    this.eventEmitter.emit(EventType.AI_SUGGESTION_GENERATED, {
      type: EventType.AI_SUGGESTION_GENERATED,
      payload: {
        entityId: proposal.id,
        proposalId: proposal.id,
        suggestionId: saved.id,
        suggestionType: AiSuggestionType.READINESS_BRIEF,
        subgroupId: proposal.subgroupId,
      },
      occurredAt: new Date(),
      organizationId: data.organizationId,
      triggeredBy: data.triggeredBy || proposal.creatorId,
    } satisfies DomainEvent);
  }

  async processProjectSuggestion(data: AiJobPayload): Promise<void> {
    const proposal = await this.proposalsService.getProposalForAi(
      data.proposalId,
      data.organizationId,
    );
    if (!proposal || proposal.stage !== ProposalStage.APPROVED) return;

    const [projectsResult, readiness] = await Promise.all([
      this.projectsService.findAll(data.organizationId, { page: 1, limit: 30 }),
      this.suggestionsRepository.findLatestPendingOrAccepted(
        proposal.id,
        data.organizationId,
        AiSuggestionType.READINESS_BRIEF,
      ),
    ]);

    const readinessSummary =
      readiness && typeof readiness.payload?.executiveSummary === 'string'
        ? readiness.payload.executiveSummary
        : null;

    const prompt = this.promptService.buildProjectBreakdownPrompt({
      title: proposal.title,
      description: proposal.description,
      problemStatement: proposal.problemStatement,
      expectedBenefits: proposal.expectedBenefits,
      estimatedImpact: proposal.estimatedImpact,
      readinessSummary,
      existingProjectNames: (projectsResult.data ?? []).map((p) => p.name),
    });

    const result = await this.geminiClient.generateStructured(
      prompt,
      ProjectBreakdownSchema,
    );

    const saved = await this.suggestionsRepository.saveNewSuggestion({
      organizationId: data.organizationId,
      proposalId: proposal.id,
      suggestionType: AiSuggestionType.PROJECT_BREAKDOWN,
      payload: result.data,
      model: result.model,
      promptTokens: result.promptTokens,
      completionTokens: result.completionTokens,
    });

    await this.proposalsService.recordGovernanceEvent(
      data.organizationId,
      proposal.id,
      null,
      GovernanceEventType.AI_ANALYSIS_COMPLETED,
      {
        workflow: 'project_breakdown',
        suggestionId: saved.id,
        taskCount: result.data.suggestedTasks.length,
      },
    );

    this.eventEmitter.emit(EventType.AI_SUGGESTION_GENERATED, {
      type: EventType.AI_SUGGESTION_GENERATED,
      payload: {
        entityId: proposal.id,
        proposalId: proposal.id,
        suggestionId: saved.id,
        suggestionType: AiSuggestionType.PROJECT_BREAKDOWN,
        subgroupId: proposal.subgroupId,
      },
      occurredAt: new Date(),
      organizationId: data.organizationId,
      triggeredBy: data.triggeredBy || proposal.creatorId,
    } satisfies DomainEvent);
  }

  async handlePermanentFailure(
    jobName: string,
    data: AiJobPayload,
    reason: string,
  ): Promise<void> {
    this.logger.error(
      `AI job ${jobName} permanently failed for proposal ${data.proposalId}: ${reason}`,
    );

    if (jobName === 'ai:summarize-proposal') {
      await this.proposalsService.updateAiAnalysis(
        data.proposalId,
        data.organizationId,
        { aiStatus: ProposalAiStatus.FAILED },
      );
    } else if (jobName === 'ai:comment-sentiment' && data.commentId) {
      await this.commentsService.updateCommentSentiment(
        data.commentId,
        data.organizationId,
        CommentSentiment.UNCATEGORIZED,
      );
      this.eventEmitter.emit(EventType.COMMENT_SENTIMENT_UPDATED, {
        type: EventType.COMMENT_SENTIMENT_UPDATED,
        payload: {
          entityId: data.commentId,
          commentId: data.commentId,
          proposalId: data.proposalId,
          sentiment: CommentSentiment.UNCATEGORIZED,
        },
        occurredAt: new Date(),
        organizationId: data.organizationId,
        triggeredBy: data.triggeredBy,
      } satisfies DomainEvent);
      return;
    }

    this.eventEmitter.emit(EventType.AI_ANALYSIS_FAILED, {
      type: EventType.AI_ANALYSIS_FAILED,
      payload: {
        entityId: data.proposalId,
        proposalId: data.proposalId,
        workflow: jobName,
      },
      occurredAt: new Date(),
      organizationId: data.organizationId,
      triggeredBy: data.triggeredBy,
    } satisfies DomainEvent);
  }

  private async consumeAiQuota(
    organizationId: string,
    isManual: boolean,
  ): Promise<boolean> {
    const entitlements =
      await this.subscriptionService.getEntitlements(organizationId);

    if (!entitlements.isActive) {
      if (isManual) {
        throw new AppError(
          ErrorCodes.SUBSCRIPTION_INACTIVE,
          'Your subscription is not active',
          403,
        );
      }
      return false;
    }

    if (entitlements.features?.ai_analysis === false) {
      if (isManual) {
        throw new AppError(
          ErrorCodes.FEATURE_NOT_AVAILABLE,
          'AI analysis is not enabled on your current plan',
          403,
        );
      }
      return false;
    }

    const limit = entitlements.maxAiJobsMonthly ?? 25;
    const allowed = await this.usageService.checkAndIncrementAiJobs(
      organizationId,
      limit,
    );

    if (!allowed) {
      if (isManual) {
        throw new AppError(
          ErrorCodes.AI_QUOTA_EXCEEDED,
          `Monthly AI quota (${limit} jobs) exceeded for your plan`,
          403,
          {
            metric: 'ai_jobs',
            limit,
            current: entitlements.usage.aiJobsMonthly,
            upgrade: { recommendedPlan: 'pro' },
          },
        );
      }
      this.logger.warn(
        `Skipping auto AI job: monthly quota reached for org ${organizationId}`,
      );
      return false;
    }

    await this.subscriptionService.invalidateEntitlements(organizationId);
    return true;
  }

  private async enqueueJob(
    name: string,
    data: AiJobPayload,
    jobId?: string,
  ): Promise<void> {
    if (!this.queueService) {
      this.logger.warn(`QueueService unavailable — skipping AI job ${name}`);
      return;
    }

    await this.queueService.addJob(name, data, {
      attempts: 3,
      jobId,
    });
  }
}
