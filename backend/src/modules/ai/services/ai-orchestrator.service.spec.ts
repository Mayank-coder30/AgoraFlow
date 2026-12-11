import { EventEmitter2 } from '@nestjs/event-emitter';
import { AiOrchestratorService } from './ai-orchestrator.service';
import { AiPromptService } from './ai-prompt.service';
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

describe('AiOrchestratorService', () => {
  let suggestionsRepository: {
    saveNewSuggestion: jest.Mock;
    findByProposalAndOrg: jest.Mock;
    findLatestPendingOrAccepted: jest.Mock;
    findByIdAndProposalAndOrg: jest.Mock;
    updateStatus: jest.Mock;
  };
  let geminiClient: { isConfigured: jest.Mock; generateStructured: jest.Mock };
  let proposalsService: {
    findAccessibleForUser: jest.Mock;
    getProposalForAi: jest.Mock;
    updateAiAnalysis: jest.Mock;
    recordGovernanceEvent: jest.Mock;
  };
  let commentsService: {
    getCommentForAi: jest.Mock;
    listRecentContentsForAi: jest.Mock;
    updateCommentSentiment: jest.Mock;
  };
  let votingService: { getTallyForAi: jest.Mock };
  let projectsService: { findAll: jest.Mock };
  let subscriptionService: {
    getEntitlements: jest.Mock;
    invalidateEntitlements: jest.Mock;
  };
  let usageService: { checkAndIncrementAiJobs: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let queueService: { addJob: jest.Mock };
  let service: AiOrchestratorService;

  beforeEach(() => {
    suggestionsRepository = {
      saveNewSuggestion: jest.fn(async (data) => ({
        id: 'sug-1',
        status: AiSuggestionStatus.PENDING_REVIEW,
        ...data,
      })),
      findByProposalAndOrg: jest.fn(async () => []),
      findLatestPendingOrAccepted: jest.fn(async () => null),
      findByIdAndProposalAndOrg: jest.fn(),
      updateStatus: jest.fn(),
    };
    geminiClient = {
      isConfigured: jest.fn(() => true),
      generateStructured: jest.fn(),
    };
    proposalsService = {
      findAccessibleForUser: jest.fn(async () => ({
        proposal: {
          id: 'prop-1',
          stage: ProposalStage.APPROVED,
          aiStatus: ProposalAiStatus.PENDING,
          aiSummary: null,
          aiCategory: null,
          subgroupId: null,
        },
        memberSubgroupIds: [],
      })),
      getProposalForAi: jest.fn(),
      updateAiAnalysis: jest.fn(),
      recordGovernanceEvent: jest.fn(),
    };
    commentsService = {
      getCommentForAi: jest.fn(),
      listRecentContentsForAi: jest.fn(async () => []),
      updateCommentSentiment: jest.fn(),
    };
    votingService = {
      getTallyForAi: jest.fn(async () => ({ yes: 3, no: 1, abstain: 0 })),
    };
    projectsService = {
      findAll: jest.fn(async () => ({ data: [{ name: 'Core Platform' }] })),
    };
    subscriptionService = {
      getEntitlements: jest.fn(async () => ({
        planId: 'free',
        isActive: true,
        maxAiJobsMonthly: 25,
        features: { ai_analysis: true },
        usage: { projects: 0, members: 1, tasks: 0, aiJobsMonthly: 2 },
      })),
      invalidateEntitlements: jest.fn(),
    };
    usageService = {
      checkAndIncrementAiJobs: jest.fn(async () => true),
    };
    eventEmitter = { emit: jest.fn() };
    queueService = { addJob: jest.fn(async () => undefined) };

    service = new AiOrchestratorService(
      suggestionsRepository as any,
      new AiPromptService(),
      geminiClient as any,
      proposalsService as any,
      commentsService as any,
      votingService as any,
      projectsService as any,
      subscriptionService as any,
      usageService as any,
      eventEmitter as unknown as EventEmitter2,
      queueService as any,
    );
  });

  it('rejects manual AI triggers with 503 when Gemini is unconfigured', async () => {
    geminiClient.isConfigured.mockReturnValue(false);

    await expect(
      service.enqueueProposalAnalysis('org-1', 'prop-1', 'u1', Role.ADMIN, true),
    ).rejects.toMatchObject({
      code: ErrorCodes.AI_NOT_CONFIGURED,
      statusCode: 503,
    });
  });

  it('rejects manual AI triggers with 403 when monthly AI quota is exceeded', async () => {
    usageService.checkAndIncrementAiJobs.mockResolvedValue(false);

    await expect(
      service.enqueueProposalAnalysis('org-1', 'prop-1', 'u1', Role.ADMIN, true),
    ).rejects.toMatchObject({
      code: ErrorCodes.AI_QUOTA_EXCEEDED,
      statusCode: 403,
    });
    expect(queueService.addJob).not.toHaveBeenCalled();
  });

  it('requires approved stage for project breakdown suggestions', async () => {
    proposalsService.findAccessibleForUser.mockResolvedValue({
      proposal: { id: 'prop-1', stage: ProposalStage.REVIEW, subgroupId: null },
      memberSubgroupIds: [],
    });

    await expect(
      service.enqueueProjectSuggestion('org-1', 'prop-1', 'u1', Role.ADMIN, true),
    ).rejects.toMatchObject({
      code: ErrorCodes.INVALID_STAGE_TRANSITION,
      statusCode: 409,
    });
  });

  it('processes proposal summary, updates DB, records governance event, and emits AI_ANALYSIS_COMPLETED', async () => {
    proposalsService.getProposalForAi.mockResolvedValue({
      id: 'prop-1',
      organizationId: 'org-1',
      creatorId: 'u1',
      subgroupId: null,
      title: 'Zero Downtime Deploys',
      description: 'Introduce blue-green rollout pipeline across API nodes.',
      stage: ProposalStage.SUBMITTED,
    });
    geminiClient.generateStructured.mockResolvedValue({
      data: {
        summary: 'Switches API rollouts to blue-green deployments to cut release risk.',
        category: 'Infrastructure',
      },
      model: 'gemini-2.5-flash',
      promptTokens: 120,
      completionTokens: 40,
    });

    await service.processProposalSummary({
      organizationId: 'org-1',
      proposalId: 'prop-1',
      triggeredBy: 'u1',
    });

    expect(proposalsService.updateAiAnalysis).toHaveBeenLastCalledWith(
      'prop-1',
      'org-1',
      {
        aiSummary:
          'Switches API rollouts to blue-green deployments to cut release risk.',
        aiCategory: 'Infrastructure',
        aiStatus: ProposalAiStatus.COMPLETED,
      },
    );
    expect(proposalsService.recordGovernanceEvent).toHaveBeenCalledWith(
      'org-1',
      'prop-1',
      null,
      GovernanceEventType.AI_ANALYSIS_COMPLETED,
      expect.objectContaining({ workflow: 'summary', category: 'Infrastructure' }),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.AI_ANALYSIS_COMPLETED,
      expect.objectContaining({ organizationId: 'org-1' }),
    );
  });

  it('stores validated project breakdown as pending_review for human confirmation', async () => {
    proposalsService.getProposalForAi.mockResolvedValue({
      id: 'prop-1',
      organizationId: 'org-1',
      creatorId: 'u1',
      subgroupId: null,
      title: 'Zero Downtime Deploys',
      description: 'Introduce blue-green rollout pipeline across API nodes.',
      stage: ProposalStage.APPROVED,
    });
    geminiClient.generateStructured.mockResolvedValue({
      data: {
        projectName: 'Blue-Green Deployment Rollout',
        projectDescription: 'Implement automated traffic shifting and health probes.',
        suggestedTasks: [
          {
            title: 'Add readiness health check endpoint',
            description: 'Ensure load balancer checks Postgres and Redis readiness.',
            priority: 'high',
            estimatedDaysFromStart: 3,
          },
        ],
      },
      model: 'gemini-2.5-flash',
      promptTokens: 250,
      completionTokens: 110,
    });

    await service.processProjectSuggestion({
      organizationId: 'org-1',
      proposalId: 'prop-1',
      triggeredBy: 'admin-1',
    });

    expect(suggestionsRepository.saveNewSuggestion).toHaveBeenCalledWith(
      expect.objectContaining({
        suggestionType: AiSuggestionType.PROJECT_BREAKDOWN,
        proposalId: 'prop-1',
        promptTokens: 250,
        completionTokens: 110,
      }),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.AI_SUGGESTION_GENERATED,
      expect.objectContaining({
        payload: expect.objectContaining({
          suggestionType: AiSuggestionType.PROJECT_BREAKDOWN,
        }),
      }),
    );
  });

  it('falls back comment sentiment to uncategorized on permanent job failure', async () => {
    await service.handlePermanentFailure(
      'ai:comment-sentiment',
      {
        organizationId: 'org-1',
        proposalId: 'prop-1',
        commentId: 'c1',
        triggeredBy: 'u2',
      },
      'Gemini timeout',
    );

    expect(commentsService.updateCommentSentiment).toHaveBeenCalledWith(
      'c1',
      'org-1',
      CommentSentiment.UNCATEGORIZED,
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.COMMENT_SENTIMENT_UPDATED,
      expect.objectContaining({
        payload: expect.objectContaining({
          commentId: 'c1',
          sentiment: CommentSentiment.UNCATEGORIZED,
        }),
      }),
    );
  });
});
