'use client';

import Link from 'next/link';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { ErrorState } from '@/components/ui/error-state';
import type { GovernanceAnalytics } from '@/types';

const STAGE_ORDER = [
  'submitted',
  'discussion',
  'voting',
  'review',
  'approved',
  'implemented',
  'rejected',
];

export function AnalyticsGovernanceSection({
  governance,
  isLoading,
  isError,
  onRetry,
}: {
  governance?: GovernanceAnalytics;
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  if (isLoading) {
    return (
      <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs">
        <div className="h-72 animate-pulse rounded-xl bg-neutral-100" />
      </section>
    );
  }

  if (isError || !governance) {
    return <ErrorState onRetry={onRetry} />;
  }

  const trendData = governance.trends.map((t) => ({
    week: t.period.slice(5),
    Submitted: t.created,
    Approved: t.approved,
    Rejected: t.rejected,
  }));

  const sentimentTotal =
    (governance.sentiment.positive ?? 0) +
    (governance.sentiment.neutral ?? 0) +
    (governance.sentiment.negative ?? 0);

  return (
    <div className="space-y-6">
      {/* KPI Strip: Approval Rate, Decision Velocity & Participation */}
      <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Approval Rate
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-neutral-900">
            {governance.outcomes.approvalRatePercent}%
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            {governance.outcomes.approvedCount + governance.outcomes.implementedCount} passed vs{' '}
            {governance.outcomes.rejectedCount} rejected
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Voter Participation
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-neutral-900">
            {governance.participation.voterParticipationRatePercent}%
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            {governance.participation.uniqueVoters} of{' '}
            {governance.participation.totalMembers} members ({governance.participation.totalVotesCast} ballots)
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Discussion Engagement
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-neutral-900">
            {governance.participation.discussionParticipationRatePercent}%
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            {governance.participation.uniqueCommenters} contributors (
            {governance.participation.totalComments} comments)
          </p>
        </div>

        <div className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs">
          <p className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
            Avg Time to Decision
          </p>
          <p className="mt-2 text-3xl font-bold tabular-nums text-neutral-900">
            {governance.outcomes.avgDecisionHours !== null
              ? governance.outcomes.avgDecisionHours >= 24
                ? `${(governance.outcomes.avgDecisionHours / 24).toFixed(1)}d`
                : `${governance.outcomes.avgDecisionHours}h`
              : '\u2014'}
          </p>
          <p className="mt-1 text-xs text-neutral-500">
            Avg {governance.participation.avgVotesPerPoll} votes per polled proposal
          </p>
        </div>
      </div>

      {/* Proposal Approval / Rejection Trends Chart */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs space-y-4">
        <div>
          <h2 className="text-base font-semibold text-neutral-900">
            Proposal Outcomes &amp; Decision Trends
          </h2>
          <p className="mt-0.5 text-xs text-neutral-500">
            Weekly volume of submitted, approved/implemented, and rejected proposals (last{' '}
            {governance.windowDays} days)
          </p>
        </div>

        <div className="h-64 w-full">
          <ResponsiveContainer width="100%" height="100%">
            <BarChart data={trendData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
              <CartesianGrid stroke="#E2E8F0" strokeDasharray="4 4" vertical={false} />
              <XAxis
                dataKey="week"
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickLine={false}
                axisLine={false}
              />
              <YAxis
                tick={{ fontSize: 11, fill: '#64748B' }}
                tickLine={false}
                axisLine={false}
                allowDecimals={false}
              />
              <Tooltip />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Submitted" fill="#3B82F6" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Approved" fill="#10B981" radius={[4, 4, 0, 0]} />
              <Bar dataKey="Rejected" fill="#EF4444" radius={[4, 4, 0, 0]} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </section>

      {/* Stage Funnel, Categories & Discussion Sentiment */}
      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-semibold text-neutral-900">
            Governance Funnel
          </h3>
          <div className="space-y-2.5">
            {STAGE_ORDER.map((stage) => {
              const count = governance.funnel[stage] ?? 0;
              const max = Math.max(
                1,
                ...STAGE_ORDER.map((s) => governance.funnel[s] ?? 0),
              );
              const width = Math.round((count / max) * 100);
              return (
                <div key={stage}>
                  <div className="flex justify-between text-xs">
                    <span className="capitalize text-neutral-700">{stage}</span>
                    <span className="font-semibold tabular-nums text-neutral-900">
                      {count}
                    </span>
                  </div>
                  <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100">
                    <div
                      className="h-full rounded-full bg-primary-600"
                      style={{ width: `${width}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        </section>

        <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-semibold text-neutral-900">
            Proposal Categories (AI Tagged)
          </h3>
          {governance.byCategory.length === 0 ? (
            <p className="text-xs text-neutral-500">No proposals submitted yet.</p>
          ) : (
            <div className="space-y-2.5">
              {governance.byCategory.slice(0, 7).map((cat) => (
                <div
                  key={cat.category}
                  className="flex items-center justify-between rounded-lg border border-neutral-100 bg-neutral-50/70 px-3 py-2 text-xs"
                >
                  <span className="font-medium text-neutral-800">
                    {cat.category}
                  </span>
                  <span className="font-semibold tabular-nums text-neutral-900">
                    {cat.count}
                  </span>
                </div>
              ))}
            </div>
          )}
        </section>

        <section className="rounded-2xl border border-neutral-200 bg-white p-5 shadow-xs space-y-3">
          <h3 className="text-sm font-semibold text-neutral-900">
            Discussion Sentiment
          </h3>
          {sentimentTotal === 0 ? (
            <p className="text-xs text-neutral-500">
              No sentiment-classified comments yet.
            </p>
          ) : (
            <div className="space-y-3">
              {[
                { key: 'positive', label: 'Positive', bar: 'bg-success-500' },
                { key: 'neutral', label: 'Neutral', bar: 'bg-neutral-400' },
                { key: 'negative', label: 'Negative', bar: 'bg-danger-500' },
              ].map((row) => {
                const count = governance.sentiment[row.key] ?? 0;
                const pct =
                  sentimentTotal > 0
                    ? Math.round((count / sentimentTotal) * 100)
                    : 0;
                return (
                  <div key={row.key}>
                    <div className="flex justify-between text-xs">
                      <span className="text-neutral-700">{row.label}</span>
                      <span className="font-semibold tabular-nums text-neutral-900">
                        {count} ({pct}%)
                      </span>
                    </div>
                    <div className="mt-1 h-2 overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className={`h-full rounded-full ${row.bar}`}
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>

      {/* Live Poll Turnout List */}
      <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs space-y-4">
        <div className="flex items-center justify-between">
          <div>
            <h3 className="text-base font-semibold text-neutral-900">
              Recent &amp; Active Poll Participation
            </h3>
            <p className="text-xs text-neutral-500">
              Turnout and live vote distribution across recent organization votes
            </p>
          </div>
          <Link
            href="/polls"
            className="text-xs font-semibold text-primary-600 hover:underline"
          >
            Open Active Polls &rarr;
          </Link>
        </div>

        {governance.recentPolls.length === 0 ? (
          <p className="text-sm text-neutral-500">
            No proposals have reached voting yet.
          </p>
        ) : (
          <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
            {governance.recentPolls.map((poll) => (
              <Link
                key={poll.id}
                href={`/proposals/${poll.id}`}
                className="block rounded-xl border border-neutral-200 p-4 transition-colors hover:border-primary-300 hover:bg-primary-50/20"
              >
                <div className="flex items-start justify-between gap-2">
                  <p className="text-sm font-semibold text-neutral-900 line-clamp-1">
                    {poll.title}
                  </p>
                  <span className="shrink-0 rounded-full bg-neutral-100 px-2 py-0.5 text-[10px] font-semibold uppercase text-neutral-700">
                    {poll.stage}
                  </span>
                </div>
                <div className="mt-2 flex flex-wrap items-center justify-between gap-2 text-xs text-neutral-600">
                  <span>
                    Yes: <strong>{poll.yes}</strong> &middot; No:{' '}
                    <strong>{poll.no}</strong> &middot; Abstain:{' '}
                    <strong>{poll.abstain}</strong>
                  </span>
                  <span className="font-semibold tabular-nums text-primary-700">
                    {poll.turnoutPercent}% turnout ({poll.totalVotes} votes)
                  </span>
                </div>
              </Link>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
