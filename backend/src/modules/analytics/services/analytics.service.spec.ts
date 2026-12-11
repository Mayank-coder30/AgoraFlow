import { EventEmitter2 } from '@nestjs/event-emitter';
import { AnalyticsService } from './analytics.service';
import { EventType, Role } from '../../../shared/enums';

describe('AnalyticsService', () => {
  let analyticsRepository: {
    getOverview: jest.Mock;
    getProjectAnalytics: jest.Mock;
    getGovernanceAnalytics: jest.Mock;
    saveAiReport: jest.Mock;
    findLatestAiReport: jest.Mock;
  };
  let subgroupsService: { getUserSubgroupIds: jest.Mock };
  let subscriptionService: { getEntitlements: jest.Mock };
  let aiOrchestratorService: {
    generateAnalyticsReport: jest.Mock;
    isAiConfigured: jest.Mock;
  };
  let eventEmitter: { emit: jest.Mock };
  let service: AnalyticsService;

  beforeEach(() => {
    analyticsRepository = {
      getOverview: jest.fn(async (_orgId, days) => ({
        windowDays: days,
        projectsCount: 3,
        milestonesCount: 5,
        completedMilestonesCount: 2,
        membersCount: 8,
        pendingInvitesCount: 1,
        tasks: {
          total: 20,
          todo: 5,
          inProgress: 7,
          done: 8,
          overdue: 2,
          unassigned: 3,
          completionRate: 40,
          byPriority: { low: 2, medium: 10, high: 6, urgent: 2 },
        },
        proposals: {
          total: 6,
          activeVoting: 1,
          pendingReview: 1,
          approved: 2,
          rejected: 1,
          implemented: 1,
        },
        taskFlow: [],
        aiUsage: { suggestionsCount: 4, acceptedSuggestionsCount: 1, tokensUsed: 1200 },
      })),
      getProjectAnalytics: jest.fn(async () => [
        {
          id: 'p1',
          name: 'Platform Migration',
          totalTasks: 10,
          doneTasks: 6,
          overdueTasks: 1,
          completionRate: 60,
          totalMilestones: 2,
          completedMilestones: 1,
        },
      ]),
      getGovernanceAnalytics: jest.fn(async () => ({
        windowDays: 30,
        funnel: { approved: 2, implemented: 1, rejected: 1 },
        outcomes: {
          approvedCount: 2,
          implementedCount: 1,
          rejectedCount: 1,
          approvalRatePercent: 75,
          avgDecisionHours: 36,
        },
        trends: [],
        byCategory: [{ category: 'Technology', count: 3 }],
        sentiment: { positive: 5, neutral: 2, negative: 1 },
        participation: {
          totalMembers: 8,
          uniqueVoters: 6,
          voterParticipationRatePercent: 75,
          uniqueCommenters: 5,
          discussionParticipationRatePercent: 63,
          totalVotesCast: 14,
          totalComments: 8,
          avgVotesPerPoll: 3.5,
        },
        recentPolls: [],
      })),
      saveAiReport: jest.fn(async (d) => ({
        id: 'rep-1',
        createdAt: new Date(),
        ...d,
      })),
      findLatestAiReport: jest.fn(async () => null),
    };

    subgroupsService = {
      getUserSubgroupIds: jest.fn(async () => ['sg-1']),
    };
    subscriptionService = {
      getEntitlements: jest.fn(async () => ({
        planId: 'pro',
        maxAiJobsMonthly: 250,
        features: { advanced_reports: true, ai_analysis: true },
        usage: { aiJobsMonthly: 12 },
      })),
    };
    aiOrchestratorService = {
      generateAnalyticsReport: jest.fn(async () => ({
        data: {
          executiveSummary: 'Delivery velocity and governance participation remain healthy.',
          overallHealth: 'strong',
          highlights: ['75% proposal approval rate'],
          risksAndBottlenecks: ['2 overdue tasks in Platform Migration'],
          governanceHealth: '75% member participation across recent polls.',
          recommendedActions: ['Assign the 3 unassigned tasks before Friday.'],
        },
        model: 'gemini-2.5-flash',
        promptTokens: 400,
        completionTokens: 180,
      })),
      isAiConfigured: jest.fn(() => true),
    };
    eventEmitter = { emit: jest.fn() };

    service = new AnalyticsService(
      analyticsRepository as any,
      subgroupsService as any,
      subscriptionService as any,
      aiOrchestratorService as any,
      eventEmitter as unknown as EventEmitter2,
    );
  });

  it('merges overview metrics with plan & AI quota entitlements', async () => {
    const res = await service.getOverview('org-1', 14);
    expect(res.tasks.total).toBe(20);
    expect(res.aiUsage.jobsMonthlyCount).toBe(12);
    expect(res.aiUsage.maxAiJobsMonthly).toBe(250);
    expect(res.plan.advancedReports).toBe(true);
  });

  it('passes null subgroup filter for admins and user subgroup IDs for members', async () => {
    await service.getGovernanceAnalytics('org-1', 'admin-1', Role.ADMIN, 90);
    expect(analyticsRepository.getGovernanceAnalytics).toHaveBeenCalledWith(
      'org-1',
      90,
      null,
    );

    await service.getGovernanceAnalytics('org-1', 'mem-1', Role.MEMBER, 90);
    expect(subgroupsService.getUserSubgroupIds).toHaveBeenCalledWith(
      'mem-1',
      'org-1',
    );
    expect(analyticsRepository.getGovernanceAnalytics).toHaveBeenLastCalledWith(
      'org-1',
      90,
      ['sg-1'],
    );
  });

  it('generates and persists an AI analytics report and emits ANALYTICS_REPORT_GENERATED', async () => {
    const res = await service.generateAiReport('org-1', 'admin-1', Role.ADMIN, 30);

    expect(res.report.id).toBe('rep-1');
    expect(analyticsRepository.saveAiReport).toHaveBeenCalledWith(
      expect.objectContaining({
        organizationId: 'org-1',
        generatedBy: 'admin-1',
        windowDays: 30,
        promptTokens: 400,
        completionTokens: 180,
      }),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.ANALYTICS_REPORT_GENERATED,
      expect.objectContaining({
        organizationId: 'org-1',
        triggeredBy: 'admin-1',
      }),
    );
  });
});
