'use client';

import {
  useAnalyticsAiReport,
  useGenerateAiAnalyticsReport,
} from '../hooks/useAnalytics';
import { useCurrentOrgRole } from '@/features/organizations/hooks/useOrganizations';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { formatRelative } from '@/lib/utils';
import { Role } from '@/types';

const HEALTH_BADGE: Record<string, { label: string; classes: string }> = {
  strong: {
    label: 'Strong Health',
    classes: 'bg-success-50 text-success-700 ring-1 ring-success-200',
  },
  steady: {
    label: 'Steady Progress',
    classes: 'bg-primary-50 text-primary-700 ring-1 ring-primary-200',
  },
  needs_attention: {
    label: 'Needs Attention',
    classes: 'bg-warning-50 text-warning-800 ring-1 ring-warning-200',
  },
};

export function AnalyticsAiReportCard({ windowDays }: { windowDays: number }) {
  const toast = useToast();
  const currentRole = useCurrentOrgRole();
  const isAdmin = currentRole === Role.ADMIN;

  const { data, isLoading, isError, refetch } = useAnalyticsAiReport();
  const generateMutation = useGenerateAiAnalyticsReport();

  async function handleGenerate() {
    try {
      await generateMutation.mutateAsync(windowDays);
      toast.success({
        title: 'AI executive report generated',
        description: 'Workspace execution & governance metrics summarized cleanly.',
      });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  const report = data?.report;
  const health = report
    ? HEALTH_BADGE[report.report.overallHealth] ?? HEALTH_BADGE.steady
    : null;

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-neutral-900">
              AI Executive Report
            </h2>
            {health && (
              <span
                className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold ${health.classes}`}
              >
                {health.label}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-neutral-500">
            Grounded executive briefing synthesized from PostgreSQL project, task, and governance telemetry.
            {data?.quota
              ? ` \u00B7 AI Quota: ${data.quota.used}/${data.quota.limit} jobs this month`
              : ''}
          </p>
        </div>

        {isAdmin && (
          <Button
            type="button"
            size="sm"
            loading={generateMutation.isPending}
            disabled={!data?.aiConfigured || generateMutation.isPending}
            onClick={handleGenerate}
          >
            {report ? 'Refresh AI Report' : 'Generate AI Report'}
          </Button>
        )}
      </div>

      {isLoading && (
        <div className="space-y-3">
          <div className="h-16 animate-pulse rounded-xl bg-neutral-100" />
          <div className="h-24 animate-pulse rounded-xl bg-neutral-100" />
        </div>
      )}

      {!isLoading && isError && <ErrorState onRetry={refetch} />}

      {!isLoading && !isError && !report && (
        <div className="rounded-xl border border-dashed border-neutral-200 bg-neutral-50/60 p-6 text-center">
          <p className="text-sm font-medium text-neutral-800">
            No AI executive report generated yet
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            {!data?.aiConfigured
              ? 'Configure GEMINI_API_KEY on the backend to enable AI-assisted analytics reporting.'
              : isAdmin
                ? `Click "Generate AI Report" to synthesize the last ${windowDays} days of workspace execution and governance insights.`
                : 'An organization administrator can generate an executive AI report from this workspace metrics.'}
          </p>
        </div>
      )}

      {!isLoading && !isError && report && (
        <div className="space-y-5">
          <div className="rounded-xl border border-neutral-100 bg-neutral-50/70 p-4">
            <p className="text-sm leading-relaxed text-neutral-800">
              {report.report.executiveSummary}
            </p>
            <p className="mt-2 text-[11px] text-neutral-400">
              Window: last {report.windowDays} days &middot; Generated{' '}
              {formatRelative(report.createdAt)} &middot; Model: {report.model} (
              {report.promptTokens + report.completionTokens} tokens)
            </p>
          </div>

          <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
            <div className="rounded-xl border border-neutral-100 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-success-700">
                Highlights
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-neutral-700">
                {report.report.highlights.map((item, i) => (
                  <li key={i} className="leading-relaxed">
                    &bull; {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-neutral-100 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-warning-700">
                Risks &amp; Bottlenecks
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-neutral-700">
                {report.report.risksAndBottlenecks.map((item, i) => (
                  <li key={i} className="leading-relaxed">
                    &bull; {item}
                  </li>
                ))}
              </ul>
            </div>

            <div className="rounded-xl border border-neutral-100 bg-white p-4">
              <h3 className="text-xs font-semibold uppercase tracking-wider text-primary-700">
                Recommended Actions
              </h3>
              <ul className="mt-2 space-y-1.5 text-xs text-neutral-700">
                {report.report.recommendedActions.map((item, i) => (
                  <li key={i} className="leading-relaxed">
                    {i + 1}. {item}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          <div className="rounded-lg border border-neutral-100 bg-neutral-50 px-4 py-3 text-xs text-neutral-700">
            <span className="font-semibold text-neutral-900">
              Governance Health:{' '}
            </span>
            {report.report.governanceHealth}
          </div>
        </div>
      )}
    </section>
  );
}
