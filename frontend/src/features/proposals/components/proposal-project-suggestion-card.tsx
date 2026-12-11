'use client';

import { useState } from 'react';
import {
  useDismissAiSuggestion,
  useProposalAiSuggestions,
  useTriggerProjectSuggestion,
} from '../hooks/useProposals';
import { useCurrentOrgRole } from '@/features/organizations/hooks/useOrganizations';
import { ConvertProposalModal } from './convert-proposal-modal';
import { Button } from '@/components/ui/button';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { ProposalStage, Role, type Proposal } from '@/types';

const PRIORITY_BADGE: Record<string, string> = {
  low: 'bg-neutral-100 text-neutral-600',
  medium: 'bg-warning-50 text-warning-700',
  high: 'bg-orange-50 text-orange-700',
  urgent: 'bg-danger-50 text-danger-700',
};

export function ProposalProjectSuggestionCard({
  proposal,
}: {
  proposal: Proposal;
}) {
  const proposalId = proposal.id;
  const stage = proposal.stage;
  const toast = useToast();
  const currentRole = useCurrentOrgRole();
  const isAdmin = currentRole === Role.ADMIN;
  const [showConvertModal, setShowConvertModal] = useState(false);

  const { data } = useProposalAiSuggestions(proposalId, stage === ProposalStage.APPROVED);
  const triggerMutation = useTriggerProjectSuggestion(proposalId);
  const dismissMutation = useDismissAiSuggestion(proposalId);

  const suggestion = data?.projectBreakdown;

  if (stage !== ProposalStage.APPROVED && !suggestion) {
    return null;
  }

  async function handleGenerate() {
    try {
      await triggerMutation.mutateAsync();
      toast.success({
        title: 'AI project plan queued',
        description: 'Suggested project and tasks will appear once generated.',
      });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  async function handleDismiss(suggestionId: string) {
    try {
      await dismissMutation.mutateAsync(suggestionId);
      toast.success({ title: 'AI suggestion dismissed' });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-xs space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3 border-b border-neutral-100 pb-4">
        <div>
          <div className="flex items-center gap-2">
            <h2 className="text-base font-semibold text-neutral-900">
              AI Project &amp; Task Breakdown
            </h2>
            {suggestion && (
              <span className="rounded-full bg-warning-50 px-2.5 py-0.5 text-[11px] font-semibold text-warning-800 ring-1 ring-warning-200">
                {suggestion.status.replace('_', ' ')}
              </span>
            )}
          </div>
          <p className="mt-0.5 text-xs text-neutral-500">
            Generated for human review before creating an execution project and tasks.
          </p>
        </div>

        {isAdmin && stage === ProposalStage.APPROVED && (
          <div className="flex flex-wrap items-center gap-2">
            {data?.aiConfigured && suggestion && suggestion.status === 'pending_review' && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={dismissMutation.isPending}
                onClick={() => handleDismiss(suggestion.id)}
              >
                Dismiss
              </Button>
            )}
            {data?.aiConfigured && (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                disabled={triggerMutation.isPending}
                onClick={handleGenerate}
              >
                {triggerMutation.isPending
                  ? 'Queuing...'
                  : suggestion
                    ? 'Regenerate Plan'
                    : 'Generate Project Plan'}
              </Button>
            )}
            <Button
              type="button"
              size="sm"
              onClick={() => setShowConvertModal(true)}
            >
              Review &amp; Convert to Project
            </Button>
          </div>
        )}
      </div>

      {!suggestion || suggestion.status === 'dismissed' ? (
        <p className="text-sm text-neutral-500">
          {data?.aiConfigured
            ? 'No active AI project breakdown yet. Click Generate Project Plan to draft tasks, or click Review & Convert to Project to create tasks manually.'
            : 'Configure GEMINI_API_KEY on the backend to draft tasks with AI, or click Review & Convert to Project to confirm tasks manually.'}
        </p>
      ) : (
        <div className="space-y-4">
          <div className="rounded-lg border border-neutral-100 bg-neutral-50/70 p-4">
            <h3 className="text-sm font-semibold text-neutral-900">
              Suggested Project: {suggestion.payload.projectName}
            </h3>
            <p className="mt-1 text-sm text-neutral-700">
              {suggestion.payload.projectDescription}
            </p>
          </div>

          <div className="space-y-2">
            <h4 className="text-xs font-semibold uppercase tracking-wider text-neutral-500">
              Suggested Tasks ({suggestion.payload.suggestedTasks.length})
            </h4>
            <div className="space-y-2">
              {suggestion.payload.suggestedTasks.map((task, index) => (
                <div
                  key={index}
                  className="rounded-lg border border-neutral-200/80 bg-white px-4 py-3"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="text-sm font-medium text-neutral-900">
                      {index + 1}. {task.title}
                    </span>
                    <div className="flex items-center gap-2">
                      {task.estimatedDaysFromStart && (
                        <span className="text-xs text-neutral-500">
                          +{task.estimatedDaysFromStart}d
                        </span>
                      )}
                      <span
                        className={`rounded-full px-2 py-0.5 text-[10px] font-semibold uppercase ${
                          PRIORITY_BADGE[task.priority] ?? PRIORITY_BADGE.medium
                        }`}
                      >
                        {task.priority}
                      </span>
                    </div>
                  </div>
                  {task.description && (
                    <p className="mt-1 text-xs text-neutral-600">
                      {task.description}
                    </p>
                  )}
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <ConvertProposalModal
        isOpen={showConvertModal}
        onClose={() => setShowConvertModal(false)}
        proposal={proposal}
        suggestion={suggestion ?? null}
      />
    </section>
  );
}
