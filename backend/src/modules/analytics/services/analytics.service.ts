import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { AnalyticsRepository } from '../repositories/analytics.repository';
import { SubgroupsService } from '../../organizations/services/subgroups.service';
import { SubscriptionService } from '../../billing/services/subscription.service';
import { AiOrchestratorService } from '../../ai/services/ai-orchestrator.service';
import { EventType, Role } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

@Injectable()
export class AnalyticsService {
  private readonly logger = new Logger(AnalyticsService.name);

  constructor(
    private readonly analyticsRepository: AnalyticsRepository,
    @Inject(forwardRef(() => SubgroupsService))
    private readonly subgroupsService: SubgroupsService,
    @Inject(forwardRef(() => SubscriptionService))
    private readonly subscriptionService: SubscriptionService,
    @Inject(forwardRef(() => AiOrchestratorService))
    private readonly aiOrchestratorService: AiOrchestratorService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async getOverview(organizationId: string, windowDays = 14) {
    const [metrics, entitlements] = await Promise.all([
      this.analyticsRepository.getOverview(organizationId, windowDays),
      this.subscriptionService.getEntitlements(organizationId),
    ]);

    return {
      ...metrics,
      aiUsage: {
        ...metrics.aiUsage,
        jobsMonthlyCount: entitlements.usage.aiJobsMonthly ?? 0,
        maxAiJobsMonthly: entitlements.maxAiJobsMonthly ?? 25,
      },
      plan: {
        planId: entitlements.planId,
        advancedReports: Boolean(entitlements.features?.advanced_reports),
      },
    };
  }

  async getProjectAnalytics(organizationId: string) {
    return this.analyticsRepository.getProjectAnalytics(organizationId);
  }

  async getGovernanceAnalytics(
    organizationId: string,
    userId: string,
    role: string,
    windowDays = 90,
  ) {
    const accessibleSubgroupIds =
      role === Role.ADMIN
        ? null
        : await this.subgroupsService.getUserSubgroupIds(userId, organizationId);

    return this.analyticsRepository.getGovernanceAnalytics(
      organizationId,
      windowDays,
      accessibleSubgroupIds,
    );
  }

  async getLatestAiReport(organizationId: string) {
    const [report, entitlements] = await Promise.all([
      this.analyticsRepository.findLatestAiReport(organizationId),
      this.subscriptionService.getEntitlements(organizationId),
    ]);

    return {
      aiConfigured: this.aiOrchestratorService.isAiConfigured(),
      report,
      quota: {
        used: entitlements.usage.aiJobsMonthly ?? 0,
        limit: entitlements.maxAiJobsMonthly ?? 25,
      },
    };
  }

  async generateAiReport(
    organizationId: string,
    userId: string,
    role: string,
    windowDays = 30,
  ) {
    const [overview, projects, governance] = await Promise.all([
      this.getOverview(organizationId, windowDays),
      this.analyticsRepository.getProjectAnalytics(organizationId),
      this.getGovernanceAnalytics(organizationId, userId, role, windowDays),
    ]);

    const aiResult = await this.aiOrchestratorService.generateAnalyticsReport(
      organizationId,
      {
        windowDays,
        overview: {
          projectsCount: overview.projectsCount,
          milestonesCount: overview.milestonesCount,
          completedMilestonesCount: overview.completedMilestonesCount,
          membersCount: overview.membersCount,
          tasks: overview.tasks,
          proposals: overview.proposals,
        },
        projects: projects.map((p) => ({
          name: p.name,
          totalTasks: p.totalTasks,
          doneTasks: p.doneTasks,
          overdueTasks: p.overdueTasks,
          completionRate: p.completionRate,
          totalMilestones: p.totalMilestones,
          completedMilestones: p.completedMilestones,
        })),
        governance: {
          funnel: governance.funnel,
          outcomes: governance.outcomes,
          byCategory: governance.byCategory,
          sentiment: governance.sentiment,
        },
        participation: governance.participation,
      },
    );

    const saved = await this.analyticsRepository.saveAiReport({
      organizationId,
      generatedBy: userId,
      windowDays,
      report: aiResult.data,
      model: aiResult.model,
      promptTokens: aiResult.promptTokens,
      completionTokens: aiResult.completionTokens,
    });

    this.logger.log(
      `AI analytics report ${saved.id} generated for org ${organizationId}`,
    );

    this.eventEmitter.emit(EventType.ANALYTICS_REPORT_GENERATED, {
      type: EventType.ANALYTICS_REPORT_GENERATED,
      payload: {
        entityId: saved.id,
        windowDays,
        overallHealth: saved.report.overallHealth,
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    const entitlements =
      await this.subscriptionService.getEntitlements(organizationId);

    return {
      aiConfigured: true,
      report: saved,
      quota: {
        used: entitlements.usage.aiJobsMonthly ?? 0,
        limit: entitlements.maxAiJobsMonthly ?? 25,
      },
    };
  }
}
