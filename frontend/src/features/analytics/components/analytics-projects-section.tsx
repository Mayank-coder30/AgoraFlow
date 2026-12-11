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
import type { ProjectAnalyticsItem } from '@/types';

export function AnalyticsProjectsSection({
  projects,
  isLoading,
  isError,
  onRetry,
}: {
  projects?: ProjectAnalyticsItem[];
  isLoading: boolean;
  isError: boolean;
  onRetry: () => void;
}) {
  if (isLoading) {
    return (
      <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs">
        <div className="h-64 animate-pulse rounded-xl bg-neutral-100" />
      </section>
    );
  }

  if (isError) {
    return <ErrorState onRetry={onRetry} />;
  }

  const list = projects ?? [];

  if (list.length === 0) {
    return (
      <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs">
        <h2 className="text-base font-semibold text-neutral-900">
          Project Execution Analytics
        </h2>
        <p className="mt-2 text-sm text-neutral-500">
          No active projects yet. Create a project or convert an approved proposal to track execution delivery.
        </p>
      </section>
    );
  }

  const chartData = list.slice(0, 8).map((p) => ({
    name: p.name.length > 18 ? `${p.name.slice(0, 16)}…` : p.name,
    Done: p.doneTasks,
    'In Progress': p.inProgressTasks,
    'To Do': p.todoTasks,
  }));

  return (
    <section className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs space-y-6">
      <div>
        <h2 className="text-base font-semibold text-neutral-900">
          Project Execution Breakdown
        </h2>
        <p className="mt-0.5 text-xs text-neutral-500">
          Task completion, milestones progress, and overdue work per project
        </p>
      </div>

      <div className="h-64 w-full">
        <ResponsiveContainer width="100%" height="100%">
          <BarChart data={chartData} margin={{ top: 8, right: 8, left: 0, bottom: 4 }}>
            <CartesianGrid stroke="#E2E8F0" strokeDasharray="4 4" vertical={false} />
            <XAxis
              dataKey="name"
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
            <Bar dataKey="Done" stackId="tasks" fill="#10B981" radius={[0, 0, 0, 0]} />
            <Bar dataKey="In Progress" stackId="tasks" fill="#3B82F6" />
            <Bar dataKey="To Do" stackId="tasks" fill="#CBD5E1" radius={[4, 4, 0, 0]} />
          </BarChart>
        </ResponsiveContainer>
      </div>

      <div className="overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead>
            <tr className="border-b border-neutral-200 text-xs font-semibold uppercase tracking-wider text-neutral-500">
              <th className="py-2.5 pr-4">Project</th>
              <th className="py-2.5 px-3">Tasks</th>
              <th className="py-2.5 px-3">Milestones</th>
              <th className="py-2.5 px-3">Overdue</th>
              <th className="py-2.5 pl-3 text-right">Completion</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-neutral-100">
            {list.map((p) => (
              <tr key={p.id} className="hover:bg-neutral-50/70">
                <td className="py-3 pr-4">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href={`/projects/${p.id}`}
                      className="font-semibold text-neutral-900 hover:text-primary-600"
                    >
                      {p.name}
                    </Link>
                    {p.sourceProposalId && (
                      <Link
                        href={`/proposals/${p.sourceProposalId}`}
                        className="rounded-full bg-primary-50 px-2 py-0.5 text-[10px] font-medium text-primary-700 hover:bg-primary-100"
                      >
                        From Proposal
                      </Link>
                    )}
                  </div>
                </td>
                <td className="py-3 px-3 tabular-nums text-neutral-700">
                  {p.doneTasks}/{p.totalTasks}
                </td>
                <td className="py-3 px-3 tabular-nums text-neutral-700">
                  {p.completedMilestones}/{p.totalMilestones}
                </td>
                <td className="py-3 px-3 tabular-nums">
                  {p.overdueTasks > 0 ? (
                    <span className="rounded-full bg-danger-50 px-2 py-0.5 text-xs font-semibold text-danger-700">
                      {p.overdueTasks}
                    </span>
                  ) : (
                    <span className="text-neutral-400">0</span>
                  )}
                </td>
                <td className="py-3 pl-3 text-right">
                  <div className="inline-flex items-center gap-2">
                    <div className="h-1.5 w-20 overflow-hidden rounded-full bg-neutral-100">
                      <div
                        className="h-full rounded-full bg-primary-600"
                        style={{ width: `${p.completionRate}%` }}
                      />
                    </div>
                    <span className="w-9 text-right tabular-nums text-xs font-semibold text-neutral-900">
                      {p.completionRate}%
                    </span>
                  </div>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
