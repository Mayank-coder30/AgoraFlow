export interface OverviewAnalytics {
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
    jobsMonthlyCount: number;
    maxAiJobsMonthly: number;
  };
  plan: {
    planId: string;
    advancedReports: boolean;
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

export interface GovernanceAnalytics {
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

export interface AnalyticsReportRecord {
  id: string;
  organizationId: string;
  generatedBy: string;
  windowDays: number;
  report: {
    executiveSummary: string;
    overallHealth: 'strong' | 'steady' | 'needs_attention';
    highlights: string[];
    risksAndBottlenecks: string[];
    governanceHealth: string;
    recommendedActions: string[];
  };
  model: string;
  promptTokens: number;
  completionTokens: number;
  createdAt: string;
}

export interface AnalyticsAiReportResponse {
  aiConfigured: boolean;
  report: AnalyticsReportRecord | null;
  quota: {
    used: number;
    limit: number;
  };
}
