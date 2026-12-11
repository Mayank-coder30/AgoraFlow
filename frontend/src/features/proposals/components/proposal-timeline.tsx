'use client';

import { useProposalTimeline } from '../hooks/useProposals';
import { ErrorState } from '@/components/ui/error-state';
import { EmptyState } from '@/components/ui/empty-state';
import { IconActivity } from '@/components/icons';
import { formatRelative } from '@/lib/utils';
import type { GovernanceEvent } from '@/types';

function describeGovernanceEvent(event: GovernanceEvent): string {
  const actorName = event.actor
    ? `${event.actor.firstName} ${event.actor.lastName}`.trim() || event.actor.email
    : 'System';
  const meta = event.metadata ?? {};

  switch (event.eventType) {
    case 'proposal_created':
      return `${actorName} created this proposal (${String(meta.stage ?? 'submitted')})`;
    case 'proposal_updated':
      return `${actorName} updated proposal details`;
    case 'stage_changed':
      return `${actorName} changed stage from ${String(meta.from ?? '?')} to ${String(meta.to ?? '?')}${meta.reason === 'voting_deadline_reached' ? ' (deadline reached)' : ''}`;
    case 'vote_cast':
      return `${actorName} cast a vote`;
    case 'vote_changed':
      return `${actorName} updated their vote`;
    case 'comment_added':
      return `${actorName} added a comment`;
    case 'comment_updated':
      return `${actorName} edited a comment`;
    case 'comment_deleted':
      return `${actorName} removed a comment`;
    case 'ai_analysis_completed': {
      const wf = meta.workflow;
      if (wf === 'readiness_brief') return 'AI generated a Decision Readiness Brief';
      if (wf === 'project_breakdown') return 'AI generated a Project & Task breakdown';
      return 'AI completed proposal summary & categorization';
    }
    case 'proposal_converted_to_project':
      return `${actorName} converted this proposal into project "${String(meta.projectName ?? 'Project')}" (${String(meta.tasksCreated ?? 0)} tasks)`;
    default:
      return `${actorName} triggered ${event.eventType}`;
  }
}

export function ProposalTimeline({ proposalId }: { proposalId: string }) {
  const { data, isLoading, isError, refetch } = useProposalTimeline(proposalId);
  const events = data?.data ?? [];

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-xs">
      <div className="flex items-center gap-2 border-b border-neutral-100 pb-4">
        <IconActivity className="h-5 w-5 text-neutral-500" />
        <h2 className="text-base font-semibold text-neutral-900">
          Governance Audit Trail
        </h2>
      </div>

      <div className="mt-4">
        {isLoading && (
          <div className="space-y-3">
            {[1, 2, 3].map((i) => (
              <div key={i} className="h-10 animate-pulse rounded-lg bg-neutral-50" />
            ))}
          </div>
        )}

        {!isLoading && isError && <ErrorState onRetry={refetch} />}

        {!isLoading && !isError && events.length === 0 && (
          <EmptyState
            icon={<IconActivity className="h-6 w-6 text-neutral-400" />}
            title="No governance events yet"
            description="Lifecycle updates and discussions appear here chronologically."
          />
        )}

        {!isLoading && !isError && events.length > 0 && (
          <ol className="space-y-3">
            {events.map((ev) => (
              <li
                key={ev.id}
                className="flex items-start justify-between gap-3 rounded-lg border border-neutral-100 bg-neutral-50/50 px-3.5 py-2.5 text-sm"
              >
                <div>
                  <p className="text-neutral-800">{describeGovernanceEvent(ev)}</p>
                  {typeof ev.metadata?.decisionNotes === 'string' &&
                    ev.metadata.decisionNotes && (
                      <p className="mt-1 text-xs text-neutral-500">
                        Note: {ev.metadata.decisionNotes}
                      </p>
                    )}
                </div>
                <span className="shrink-0 text-xs text-neutral-400">
                  {formatRelative(ev.createdAt)}
                </span>
              </li>
            ))}
          </ol>
        )}
      </div>
    </section>
  );
}
