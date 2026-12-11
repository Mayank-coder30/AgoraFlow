'use client';

import { useState } from 'react';
import {
  useAnalyticsOverview,
  useGovernanceAnalytics,
  useProjectAnalytics,
} from '@/features/analytics/hooks/useAnalytics';
import { TasksTrendChart } from '@/features/dashboard/components/tasks-trend-chart';
import { AnalyticsProjectsSection } from '@/features/analytics/components/analytics-projects-section';
import { AnalyticsGovernanceSection } from '@/features/analytics/components/analytics-governance-section';
import { AnalyticsAiReportCard } from '@/features/analytics/components/analytics-ai-report-card';
import { PageSkeleton } from '@/components/ui/page-skeleton';
import { ErrorState } from '@/components/ui/error-state';
import { useOrgWorkspaceContext } from '@/features/organizations/hooks/useOrgWorkspaceContext';

const WINDOW_OPTIONS = [
  { days: 14, label: '14 Days' },
  { days: 30, label: '30 Days' },
  { days: 90, label: '90 Days' },
];

export default function AnalyticsPage() {
  const [windowDays, setWindowDays] = useState<number>(30);
  const { hasValidOrgContext } = useOrgWorkspaceContext();

  const overviewQuery = useAnalyticsOverview(windowDays);
  const projectsQuery = useProjectAnalytics();
  const governanceQuery = useGovernanceAnalytics(windowDays);

  if (!hasValidOrgContext) {
    return (
      <div className="rounded-2xl border border-neutral-200 bg-white p-8 text-center">
        <p className="text-sm text-neutral-600">
          Select an active organization workspace to view analytics.
        </p>
      </div>
    );
  }

  if (overviewQuery.isLoading) {
    return <PageSkeleton variant="dashboard" />;
  }

  if (overviewQuery.isError || !overviewQuery.data) {
    return <ErrorState onRetry={overviewQuery.refetch} />;
  }

  const ov = overviewQuery.data;

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="flex flex-col gap-4 rounded-2xl border border-neutral-200/80 bg-white px-6 py-6 shadow-xs sm:flex-row sm:items-center sm:justify-between">
        <div>
          <span className="inline-flex items-center rounded-full bg-primary-50 px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wider text-primary-700 ring-1 ring-primary-200">
            Live Workspace Telemetry
          </span>
          <h1 className="mt-2 text-2xl font-bold tracking-tight text-neutral-900 sm:text-3xl">
            Analytics &amp; Reporting
          </h1>
          <p className="mt-1 text-sm text-neutral-500">
            Real-time organization delivery metrics, project health, governance trends, and AI executive summaries.
          </p>
        </div>

        <div className="inline-flex rounded-lg border border-neutral-200 bg-neutral-50 p-1">
          {WINDOW_OPTIONS.map((opt) => (
            <button
              key={opt.days}
              type="button"
              onClick={() => setWindowDays(opt.days)}
              className={`cursor-pointer rounded-md px-3 py-1.5 text-xs font-semibold transition-colors ${
                windowDays === opt.days
                  ? 'bg-white text-neutral-900 shadow-xs'
                  : 'text-neutral-500 hover:text-neutral-800'
              }`}
            >
              {opt.label}
            </button>
          ))}
        </div>
      </header>

      {/* Organization Execution KPIs */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Task Completion
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-neutral-900">
            {ov.tasks.completionRate}%
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            {ov.tasks.done} of {ov.tasks.total} tasks completed ({ov.tasks.overdue} overdue)
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Active Projects &amp; Milestones
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-neutral-900">
            {ov.projectsCount}
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            {ov.completedMilestonesCount}/{ov.milestonesCount} milestones completed
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Governance Pipeline
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-neutral-900">
            {ov.proposals.total}
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            {ov.proposals.activeVoting} active voting &middot; {ov.proposals.implemented} converted
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            AI Suggestions &amp; Usage
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-neutral-900">
            {ov.aiUsage.jobsMonthlyCount}/{ov.aiUsage.maxAiJobsMonthly}
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            {ov.aiUsage.acceptedSuggestionsCount}/{ov.aiUsage.suggestionsCount} plans confirmed &middot;{' '}
            {ov.aiUsage.tokensUsed.toLocaleString()} tokens
          </p>
        </div>
      </div>

      {/* Task Velocity Trend */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs space-y-3">
        <div className="flex items-center justify-between">
          <div>
            <h2 className="text-base font-semibold text-neutral-900">
              Organization Task Velocity
            </h2>
            <p className="text-xs text-neutral-500">
              Daily created vs completed tasks across all active projects (last {windowDays} days)
            </p>
          </div>
          <div className="flex gap-3 text-xs text-neutral-600">
            <span>Urgent: {ov.tasks.byPriority.urgent}</span>
            <span>High: {ov.tasks.byPriority.high}</span>
            <span>Unassigned: {ov.tasks.unassigned}</span>
          </div>
        </div>
        <TasksTrendChart serverSeries={ov.taskFlow} height={280} />
      </section>

      {/* AI Executive Report */}
      <AnalyticsAiReportCard windowDays={windowDays} />

      {/* Governance Trends & Participation Rates */}
      <AnalyticsGovernanceSection
        governance={governanceQuery.data}
        isLoading={governanceQuery.isLoading}
        isError={governanceQuery.isError}
        onRetry={governanceQuery.refetch}
      />

      {/* Project-Level Execution Breakdown */}
      <AnalyticsProjectsSection
        projects={projectsQuery.data}
        isLoading={projectsQuery.isLoading}
        isError={projectsQuery.isError}
        onRetry={projectsQuery.refetch}
      />
    </div>
  );
}
