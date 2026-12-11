import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, Repository } from 'typeorm';
import { AnalyticsReport } from '../entities/analytics-report.entity';

export interface OverviewMetrics {
  windowDays: number;
  projectsCount: number;
  milestonesCount: number;
  completedMilestonesCount: number;
  membersCount: number;
  pendingInvitesCount: number;
  tasks: {
    total: number;
    todo: number;
    inProgress: number;
    done: number;
    overdue: number;
    unassigned: number;
    completionRate: number;
    byPriority: {
      low: number;
      medium: number;
      high: number;
      urgent: number;
    };
  };
  proposals: {
    total: number;
    activeVoting: number;
    pendingReview: number;
    approved: number;
    rejected: number;
    implemented: number;
  };
  taskFlow: Array<{
    date: string;
    created: number;
    completed: number;
  }>;
  aiUsage: {
    suggestionsCount: number;
    acceptedSuggestionsCount: number;
    tokensUsed: number;
  };
}

export interface ProjectAnalyticsItem {
  id: string;
  name: string;
  description: string | null;
  sourceProposalId: string | null;
  totalTasks: number;
  todoTasks: number;
  inProgressTasks: number;
  doneTasks: number;
  overdueTasks: number;
  totalMilestones: number;
  completedMilestones: number;
  completionRate: number;
  createdAt: string;
  updatedAt: string;
}

export interface GovernanceAnalyticsMetrics {
  windowDays: number;
  funnel: Record<string, number>;
  outcomes: {
    approvedCount: number;
    implementedCount: number;
    rejectedCount: number;
    approvalRatePercent: number;
    avgDecisionHours: number | null;
  };
  trends: Array<{
    period: string;
    created: number;
    approved: number;
    rejected: number;
  }>;
  byCategory: Array<{ category: string; count: number }>;
  sentiment: Record<string, number>;
  participation: {
    totalMembers: number;
    uniqueVoters: number;
    voterParticipationRatePercent: number;
    uniqueCommenters: number;
    discussionParticipationRatePercent: number;
    totalVotesCast: number;
    totalComments: number;
    avgVotesPerPoll: number;
  };
  recentPolls: Array<{
    id: string;
    title: string;
    stage: string;
    yes: number;
    no: number;
    abstain: number;
    totalVotes: number;
    turnoutPercent: number;
    votingEndsAt: string | null;
  }>;
}

@Injectable()
export class AnalyticsRepository {
  constructor(
    @InjectRepository(AnalyticsReport)
    private readonly reportRepo: Repository<AnalyticsReport>,
    private readonly dataSource: DataSource,
  ) {}

  async getOverview(
    organizationId: string,
    windowDays: number,
  ): Promise<OverviewMetrics> {
    const [
      projectRows,
      milestoneRows,
      taskRows,
      memberRows,
      inviteRows,
      proposalRows,
      flowRows,
      aiRows,
    ] = await Promise.all([
      this.dataSource.query(
        `SELECT COUNT(*) AS "count"
         FROM "projects"
         WHERE "organization_id" = $1 AND "deleted_at" IS NULL`,
        [organizationId],
      ),
      this.dataSource.query(
        `SELECT
           COUNT(*) AS "total",
           COUNT(*) FILTER (WHERE pm."status" = 'completed') AS "completed"
         FROM "project_milestones" pm
         INNER JOIN "projects" p ON p."id" = pm."project_id" AND p."deleted_at" IS NULL
         WHERE pm."organization_id" = $1`,
        [organizationId],
      ),
      this.dataSource.query(
        `SELECT
           COUNT(*) AS "total",
           COUNT(*) FILTER (WHERE t."status" = 'todo') AS "todo",
           COUNT(*) FILTER (WHERE t."status" = 'in_progress') AS "in_progress",
           COUNT(*) FILTER (WHERE t."status" = 'done') AS "done",
           COUNT(*) FILTER (WHERE t."status" <> 'done' AND t."due_date" IS NOT NULL AND t."due_date" < CURRENT_DATE) AS "overdue",
           COUNT(*) FILTER (WHERE t."assigned_to" IS NULL) AS "unassigned",
           COUNT(*) FILTER (WHERE t."priority" = 'low') AS "low",
           COUNT(*) FILTER (WHERE t."priority" = 'medium') AS "medium",
           COUNT(*) FILTER (WHERE t."priority" = 'high') AS "high",
           COUNT(*) FILTER (WHERE t."priority" = 'urgent') AS "urgent"
         FROM "tasks" t
         INNER JOIN "projects" p ON p."id" = t."project_id" AND p."deleted_at" IS NULL
         WHERE t."organization_id" = $1 AND t."deleted_at" IS NULL`,
        [organizationId],
      ),
      this.dataSource.query(
        `SELECT COUNT(*) AS "count"
         FROM "memberships"
         WHERE "organization_id" = $1`,
        [organizationId],
      ),
      this.dataSource.query(
        `SELECT COUNT(*) AS "count"
         FROM "invites"
         WHERE "organization_id" = $1
           AND "used_at" IS NULL
           AND "revoked_at" IS NULL
           AND "expires_at" > now()`,
        [organizationId],
      ),
      this.dataSource.query(
        `SELECT
           COUNT(*) FILTER (WHERE "stage" <> 'draft') AS "total",
           COUNT(*) FILTER (WHERE "stage" = 'voting') AS "active_voting",
           COUNT(*) FILTER (WHERE "stage" = 'review') AS "pending_review",
           COUNT(*) FILTER (WHERE "stage" = 'approved') AS "approved",
           COUNT(*) FILTER (WHERE "stage" = 'rejected') AS "rejected",
           COUNT(*) FILTER (WHERE "stage" = 'implemented') AS "implemented"
         FROM "proposals"
         WHERE "organization_id" = $1 AND "deleted_at" IS NULL`,
        [organizationId],
      ),
      this.dataSource.query(
        `WITH days AS (
           SELECT generate_series(
             CURRENT_DATE - ($2::int - 1),
             CURRENT_DATE,
             interval '1 day'
           )::date AS d
         ),
         created_counts AS (
           SELECT t."created_at"::date AS d, COUNT(*) AS cnt
           FROM "tasks" t
           INNER JOIN "projects" p ON p."id" = t."project_id" AND p."deleted_at" IS NULL
           WHERE t."organization_id" = $1
             AND t."deleted_at" IS NULL
             AND t."created_at" >= CURRENT_DATE - ($2::int - 1)
           GROUP BY 1
         ),
         completed_counts AS (
           SELECT t."updated_at"::date AS d, COUNT(*) AS cnt
           FROM "tasks" t
           INNER JOIN "projects" p ON p."id" = t."project_id" AND p."deleted_at" IS NULL
           WHERE t."organization_id" = $1
             AND t."deleted_at" IS NULL
             AND t."status" = 'done'
             AND t."updated_at" >= CURRENT_DATE - ($2::int - 1)
           GROUP BY 1
         )
         SELECT
           to_char(days.d, 'YYYY-MM-DD') AS "date",
           COALESCE(created_counts.cnt, 0) AS "created",
           COALESCE(completed_counts.cnt, 0) AS "completed"
         FROM days
         LEFT JOIN created_counts ON created_counts.d = days.d
         LEFT JOIN completed_counts ON completed_counts.d = days.d
         ORDER BY days.d ASC`,
        [organizationId, windowDays],
      ),
      this.dataSource.query(
        `SELECT
           COUNT(*) AS "suggestions_count",
           COUNT(*) FILTER (WHERE "status" = 'accepted') AS "accepted_count",
           COALESCE(SUM("prompt_tokens" + "completion_tokens"), 0) AS "tokens_used"
         FROM "proposal_ai_suggestions"
         WHERE "organization_id" = $1`,
        [organizationId],
      ),
    ]);

    const t = taskRows[0] ?? {};
    const totalTasks = parseInt(t.total ?? '0', 10);
    const doneTasks = parseInt(t.done ?? '0', 10);
    const pr = proposalRows[0] ?? {};
    const ms = milestoneRows[0] ?? {};
    const ai = aiRows[0] ?? {};

    return {
      windowDays,
      projectsCount: parseInt(projectRows[0]?.count ?? '0', 10),
      milestonesCount: parseInt(ms.total ?? '0', 10),
      completedMilestonesCount: parseInt(ms.completed ?? '0', 10),
      membersCount: parseInt(memberRows[0]?.count ?? '0', 10),
      pendingInvitesCount: parseInt(inviteRows[0]?.count ?? '0', 10),
      tasks: {
        total: totalTasks,
        todo: parseInt(t.todo ?? '0', 10),
        inProgress: parseInt(t.in_progress ?? '0', 10),
        done: doneTasks,
        overdue: parseInt(t.overdue ?? '0', 10),
        unassigned: parseInt(t.unassigned ?? '0', 10),
        completionRate:
          totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0,
        byPriority: {
          low: parseInt(t.low ?? '0', 10),
          medium: parseInt(t.medium ?? '0', 10),
          high: parseInt(t.high ?? '0', 10),
          urgent: parseInt(t.urgent ?? '0', 10),
        },
      },
      proposals: {
        total: parseInt(pr.total ?? '0', 10),
        activeVoting: parseInt(pr.active_voting ?? '0', 10),
        pendingReview: parseInt(pr.pending_review ?? '0', 10),
        approved: parseInt(pr.approved ?? '0', 10),
        rejected: parseInt(pr.rejected ?? '0', 10),
        implemented: parseInt(pr.implemented ?? '0', 10),
      },
      taskFlow: (flowRows as Array<{ date: string; created: string; completed: string }>).map(
        (r) => ({
          date: r.date,
          created: parseInt(r.created ?? '0', 10),
          completed: parseInt(r.completed ?? '0', 10),
        }),
      ),
      aiUsage: {
        suggestionsCount: parseInt(ai.suggestions_count ?? '0', 10),
        acceptedSuggestionsCount: parseInt(ai.accepted_count ?? '0', 10),
        tokensUsed: parseInt(ai.tokens_used ?? '0', 10),
      },
    };
  }

  async getProjectAnalytics(
    organizationId: string,
  ): Promise<ProjectAnalyticsItem[]> {
    const rows: Array<Record<string, string | null>> =
      await this.dataSource.query(
        `WITH task_stats AS (
           SELECT
             "project_id",
             COUNT(*) AS "total_tasks",
             COUNT(*) FILTER (WHERE "status" = 'todo') AS "todo_tasks",
             COUNT(*) FILTER (WHERE "status" = 'in_progress') AS "in_progress_tasks",
             COUNT(*) FILTER (WHERE "status" = 'done') AS "done_tasks",
             COUNT(*) FILTER (WHERE "status" <> 'done' AND "due_date" IS NOT NULL AND "due_date" < CURRENT_DATE) AS "overdue_tasks"
           FROM "tasks"
           WHERE "organization_id" = $1 AND "deleted_at" IS NULL
           GROUP BY "project_id"
         ),
         milestone_stats AS (
           SELECT
             "project_id",
             COUNT(*) AS "total_milestones",
             COUNT(*) FILTER (WHERE "status" = 'completed') AS "completed_milestones"
           FROM "project_milestones"
           WHERE "organization_id" = $1
           GROUP BY "project_id"
         )
         SELECT
           p."id",
           p."name",
           p."description",
           p."source_proposal_id",
           p."created_at",
           p."updated_at",
           COALESCE(ts."total_tasks", 0) AS "total_tasks",
           COALESCE(ts."todo_tasks", 0) AS "todo_tasks",
           COALESCE(ts."in_progress_tasks", 0) AS "in_progress_tasks",
           COALESCE(ts."done_tasks", 0) AS "done_tasks",
           COALESCE(ts."overdue_tasks", 0) AS "overdue_tasks",
           COALESCE(ms."total_milestones", 0) AS "total_milestones",
           COALESCE(ms."completed_milestones", 0) AS "completed_milestones"
         FROM "projects" p
         LEFT JOIN task_stats ts ON ts."project_id" = p."id"
         LEFT JOIN milestone_stats ms ON ms."project_id" = p."id"
         WHERE p."organization_id" = $1 AND p."deleted_at" IS NULL
         ORDER BY p."created_at" DESC
         LIMIT 100`,
        [organizationId],
      );

    return rows.map((r) => {
      const totalTasks = parseInt(r.total_tasks ?? '0', 10);
      const doneTasks = parseInt(r.done_tasks ?? '0', 10);
      return {
        id: String(r.id),
        name: String(r.name),
        description: r.description ?? null,
        sourceProposalId: r.source_proposal_id ?? null,
        totalTasks,
        todoTasks: parseInt(r.todo_tasks ?? '0', 10),
        inProgressTasks: parseInt(r.in_progress_tasks ?? '0', 10),
        doneTasks,
        overdueTasks: parseInt(r.overdue_tasks ?? '0', 10),
        totalMilestones: parseInt(r.total_milestones ?? '0', 10),
        completedMilestones: parseInt(r.completed_milestones ?? '0', 10),
        completionRate:
          totalTasks > 0 ? Math.round((doneTasks / totalTasks) * 100) : 0,
        createdAt: String(r.created_at),
        updatedAt: String(r.updated_at),
      };
    });
  }

  async getGovernanceAnalytics(
    organizationId: string,
    windowDays: number,
    accessibleSubgroupIds: string[] | null,
  ): Promise<GovernanceAnalyticsMetrics> {
    const [
      stageRows,
      outcomeRows,
      trendRows,
      categoryRows,
      sentimentRows,
      participationRows,
      pollRows,
    ] = await Promise.all([
      this.dataSource.query(
        `SELECT "stage", COUNT(*) AS "count"
         FROM "proposals"
         WHERE "organization_id" = $1 AND "deleted_at" IS NULL
         GROUP BY "stage"`,
        [organizationId],
      ),
      this.dataSource.query(
        `SELECT
           COUNT(*) FILTER (WHERE "stage" = 'approved') AS "approved_count",
           COUNT(*) FILTER (WHERE "stage" = 'implemented') AS "implemented_count",
           COUNT(*) FILTER (WHERE "stage" = 'rejected') AS "rejected_count",
           AVG(EXTRACT(EPOCH FROM ("decided_at" - "created_at")) / 3600.0)
             FILTER (WHERE "decided_at" IS NOT NULL) AS "avg_decision_hours"
         FROM "proposals"
         WHERE "organization_id" = $1 AND "deleted_at" IS NULL`,
        [organizationId],
      ),
      this.dataSource.query(
        `WITH weeks AS (
           SELECT generate_series(
             date_trunc('week', CURRENT_DATE - ($2::int - 1)),
             date_trunc('week', CURRENT_DATE),
             interval '1 week'
           )::date AS w
         ),
         created_p AS (
           SELECT date_trunc('week', "created_at")::date AS w, COUNT(*) AS cnt
           FROM "proposals"
           WHERE "organization_id" = $1
             AND "deleted_at" IS NULL
             AND "stage" <> 'draft'
             AND "created_at" >= CURRENT_DATE - ($2::int - 1)
           GROUP BY 1
         ),
         decided_p AS (
           SELECT
             date_trunc('week', COALESCE("decided_at", "updated_at"))::date AS w,
             COUNT(*) FILTER (WHERE "stage" IN ('approved', 'implemented')) AS approved_cnt,
             COUNT(*) FILTER (WHERE "stage" = 'rejected') AS rejected_cnt
           FROM "proposals"
           WHERE "organization_id" = $1
             AND "deleted_at" IS NULL
             AND COALESCE("decided_at", "updated_at") >= CURRENT_DATE - ($2::int - 1)
           GROUP BY 1
         )
         SELECT
           to_char(weeks.w, 'YYYY-MM-DD') AS "period",
           COALESCE(created_p.cnt, 0) AS "created",
           COALESCE(decided_p.approved_cnt, 0) AS "approved",
           COALESCE(decided_p.rejected_cnt, 0) AS "rejected"
         FROM weeks
         LEFT JOIN created_p ON created_p.w = weeks.w
         LEFT JOIN decided_p ON decided_p.w = weeks.w
         ORDER BY weeks.w ASC`,
        [organizationId, windowDays],
      ),
      this.dataSource.query(
        `SELECT
           COALESCE(NULLIF(TRIM("ai_category"), ''), 'Uncategorized') AS "category",
           COUNT(*) AS "count"
         FROM "proposals"
         WHERE "organization_id" = $1
           AND "deleted_at" IS NULL
           AND "stage" <> 'draft'
         GROUP BY 1
         ORDER BY "count" DESC`,
        [organizationId],
      ),
      this.dataSource.query(
        `SELECT pc."sentiment", COUNT(*) AS "count"
         FROM "proposal_comments" pc
         INNER JOIN "proposals" p ON p."id" = pc."proposal_id" AND p."deleted_at" IS NULL
         WHERE pc."organization_id" = $1 AND pc."deleted_at" IS NULL
         GROUP BY pc."sentiment"`,
        [organizationId],
      ),
      this.dataSource.query(
        `SELECT
           (SELECT COUNT(*) FROM "memberships" WHERE "organization_id" = $1) AS "total_members",
           (SELECT COUNT(DISTINCT "user_id") FROM "proposal_votes" WHERE "organization_id" = $1) AS "unique_voters",
           (SELECT COUNT(*) FROM "proposal_votes" WHERE "organization_id" = $1) AS "total_votes_cast",
           (SELECT COUNT(DISTINCT pc."author_id")
            FROM "proposal_comments" pc
            INNER JOIN "proposals" p ON p."id" = pc."proposal_id" AND p."deleted_at" IS NULL
            WHERE pc."organization_id" = $1 AND pc."deleted_at" IS NULL) AS "unique_commenters",
           (SELECT COUNT(*)
            FROM "proposal_comments" pc
            INNER JOIN "proposals" p ON p."id" = pc."proposal_id" AND p."deleted_at" IS NULL
            WHERE pc."organization_id" = $1 AND pc."deleted_at" IS NULL) AS "total_comments",
           (SELECT COUNT(*)
            FROM "proposals"
            WHERE "organization_id" = $1
              AND "deleted_at" IS NULL
              AND "stage" IN ('voting', 'review', 'approved', 'rejected', 'implemented')) AS "polled_proposals"`,
        [organizationId],
      ),
      this.dataSource.query(
        `SELECT
           p."id",
           p."title",
           p."stage",
           p."voting_ends_at",
           COUNT(pv."id") FILTER (WHERE pv."vote_type" = 'yes') AS "yes_count",
           COUNT(pv."id") FILTER (WHERE pv."vote_type" = 'no') AS "no_count",
           COUNT(pv."id") FILTER (WHERE pv."vote_type" = 'abstain') AS "abstain_count",
           COUNT(pv."id") AS "total_votes"
         FROM "proposals" p
         LEFT JOIN "proposal_votes" pv ON pv."proposal_id" = p."id" AND pv."organization_id" = $1
         WHERE p."organization_id" = $1
           AND p."deleted_at" IS NULL
           AND p."stage" IN ('voting', 'review', 'approved', 'rejected', 'implemented')
           AND (
             $2::boolean = true
             OR p."subgroup_id" IS NULL
             OR p."subgroup_id" = ANY($3::uuid[])
           )
         GROUP BY p."id"
         ORDER BY
           CASE WHEN p."stage" = 'voting' THEN 0 ELSE 1 END,
           p."updated_at" DESC
         LIMIT 8`,
        [
          organizationId,
          accessibleSubgroupIds === null,
          accessibleSubgroupIds ?? [],
        ],
      ),
    ]);

    const funnel: Record<string, number> = {
      draft: 0,
      submitted: 0,
      discussion: 0,
      voting: 0,
      review: 0,
      approved: 0,
      rejected: 0,
      implemented: 0,
    };
    for (const r of stageRows as Array<{ stage: string; count: string }>) {
      funnel[r.stage] = parseInt(r.count ?? '0', 10);
    }

    const out = outcomeRows[0] ?? {};
    const approvedCount = parseInt(out.approved_count ?? '0', 10);
    const implementedCount = parseInt(out.implemented_count ?? '0', 10);
    const rejectedCount = parseInt(out.rejected_count ?? '0', 10);
    const totalPassed = approvedCount + implementedCount;
    const totalDecided = totalPassed + rejectedCount;
    const avgDecisionHours =
      out.avg_decision_hours !== null && out.avg_decision_hours !== undefined
        ? Math.round(parseFloat(out.avg_decision_hours) * 10) / 10
        : null;

    const sentiment: Record<string, number> = {
      positive: 0,
      negative: 0,
      neutral: 0,
      pending: 0,
      uncategorized: 0,
    };
    for (const r of sentimentRows as Array<{ sentiment: string; count: string }>) {
      sentiment[r.sentiment] = parseInt(r.count ?? '0', 10);
    }

    const part = participationRows[0] ?? {};
    const totalMembers = parseInt(part.total_members ?? '0', 10);
    const uniqueVoters = parseInt(part.unique_voters ?? '0', 10);
    const uniqueCommenters = parseInt(part.unique_commenters ?? '0', 10);
    const totalVotesCast = parseInt(part.total_votes_cast ?? '0', 10);
    const totalComments = parseInt(part.total_comments ?? '0', 10);
    const polledProposals = parseInt(part.polled_proposals ?? '0', 10);

    return {
      windowDays,
      funnel,
      outcomes: {
        approvedCount,
        implementedCount,
        rejectedCount,
        approvalRatePercent:
          totalDecided > 0 ? Math.round((totalPassed / totalDecided) * 100) : 0,
        avgDecisionHours,
      },
      trends: (
        trendRows as Array<{
          period: string;
          created: string;
          approved: string;
          rejected: string;
        }>
      ).map((r) => ({
        period: r.period,
        created: parseInt(r.created ?? '0', 10),
        approved: parseInt(r.approved ?? '0', 10),
        rejected: parseInt(r.rejected ?? '0', 10),
      })),
      byCategory: (
        categoryRows as Array<{ category: string; count: string }>
      ).map((r) => ({
        category: r.category,
        count: parseInt(r.count ?? '0', 10),
      })),
      sentiment,
      participation: {
        totalMembers,
        uniqueVoters,
        voterParticipationRatePercent:
          totalMembers > 0
            ? Math.round((uniqueVoters / totalMembers) * 100)
            : 0,
        uniqueCommenters,
        discussionParticipationRatePercent:
          totalMembers > 0
            ? Math.round((uniqueCommenters / totalMembers) * 100)
            : 0,
        totalVotesCast,
        totalComments,
        avgVotesPerPoll:
          polledProposals > 0
            ? Math.round((totalVotesCast / polledProposals) * 10) / 10
            : 0,
      },
      recentPolls: (
        pollRows as Array<{
          id: string;
          title: string;
          stage: string;
          voting_ends_at: string | null;
          yes_count: string;
          no_count: string;
          abstain_count: string;
          total_votes: string;
        }>
      ).map((r) => {
        const totalVotes = parseInt(r.total_votes ?? '0', 10);
        return {
          id: r.id,
          title: r.title,
          stage: r.stage,
          yes: parseInt(r.yes_count ?? '0', 10),
          no: parseInt(r.no_count ?? '0', 10),
          abstain: parseInt(r.abstain_count ?? '0', 10),
          totalVotes,
          turnoutPercent:
            totalMembers > 0
              ? Math.min(100, Math.round((totalVotes / totalMembers) * 100))
              : 0,
          votingEndsAt: r.voting_ends_at,
        };
      }),
    };
  }

  async saveAiReport(data: {
    organizationId: string;
    generatedBy: string;
    windowDays: number;
    report: AnalyticsReport['report'];
    model: string;
    promptTokens: number;
    completionTokens: number;
  }): Promise<AnalyticsReport> {
    const entity = this.reportRepo.create(data);
    return this.reportRepo.save(entity);
  }

  async findLatestAiReport(
    organizationId: string,
  ): Promise<AnalyticsReport | null> {
    return this.reportRepo.findOne({
      where: { organizationId },
      order: { createdAt: 'DESC' },
    });
  }
}
