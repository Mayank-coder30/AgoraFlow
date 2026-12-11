'use client';

import {
  useProposalAiSuggestions,
  useTriggerProposalAnalyze,
  useTriggerReadinessBrief,
} from '../hooks/useProposals';
import { useHasPermission } from '@/features/organizations/hooks/useOrganizations';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { IconBolt } from '@/components/icons';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import { Permission, ProposalStage, Role } from '@/types';
import { useCurrentOrgRole } from '@/features/organizations/hooks/useOrganizations';

const RISK_STYLES: Record<'low' | 'medium' | 'high', string> = {
  low: 'bg-success-50 text-success-700 ring-1 ring-success-200',
  medium: 'bg-warning-50 text-warning-700 ring-1 ring-warning-200',
  high: 'bg-danger-50 text-danger-700 ring-1 ring-danger-200',
};

export function ProposalAiCard({
  proposalId,
  stage,
}: {
  proposalId: string;
  stage: ProposalStage;
}) {
  const toast = useToast();
  const canTriggerAi = useHasPermission(Permission.AI_TRIGGER);
  const currentRole = useCurrentOrgRole();
  const isAdmin = currentRole === Role.ADMIN;

  const isSubmittedOrLater = stage !== ProposalStage.DRAFT;

  const { data, isLoading, isError, refetch } = useProposalAiSuggestions(
    proposalId,
    isSubmittedOrLater,
  );
  const analyzeMutation = useTriggerProposalAnalyze(proposalId);
  const readinessMutation = useTriggerReadinessBrief(proposalId);

  if (!isSubmittedOrLater) {
    return null;
  }

  async function handleAnalyze() {
    try {
      await analyzeMutation.mutateAsync();
      toast.success({
        title: 'AI summary queued',
        description: 'Summary and category will update shortly.',
      });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  async function handleReadinessBrief() {
    try {
      await readinessMutation.mutateAsync();
      toast.success({
        title: 'Decision readiness brief queued',
        description: 'Review brief will appear once Gemini processing finishes.',
      });
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  const readiness = data?.readinessBrief?.payload;

  return (
    <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-xs space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-neutral-100 pb-4">
        <div className="flex items-center gap-2">
          <div className="flex h-7 w-7 items-center justify-center rounded-lg bg-primary-50 text-primary-600">
            <IconBolt className="h-4 w-4" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-neutral-900">
              AI Intelligence
            </h2>
            {data && (
              <p className="text-xs text-neutral-500">
                Monthly AI usage: {data.quota.used} / {data.quota.limit} jobs
              </p>
            )}
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {data?.aiCategory && (
            <span className="inline-flex items-center rounded-full bg-primary-50 px-2.5 py-0.5 text-xs font-semibold text-primary-700 ring-1 ring-primary-200">
              {data.aiCategory}
            </span>
          )}
          {canTriggerAi && data?.aiConfigured && (
            <Button
              type="button"
              size="sm"
              variant="secondary"
              disabled={analyzeMutation.isPending}
              onClick={handleAnalyze}
            >
              {analyzeMutation.isPending ? 'Queuing...' : 'Refresh Summary'}
            </Button>
          )}
        </div>
      </div>

      {isLoading && (
        <div className="space-y-2.5">
          <div className="h-4 w-1/3 animate-pulse rounded bg-neutral-100" />
          <div className="h-16 animate-pulse rounded-lg bg-neutral-50" />
        </div>
      )}

      {!isLoading && isError && <ErrorState onRetry={refetch} />}

      {!isLoading && !isError && data && (
        <div className="space-y-5">
          {!data.aiConfigured && !data.aiSummary && (
            <div className="rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-xs text-neutral-600">
              Gemini AI is not configured (`GEMINI_API_KEY` is unset on the backend/worker). Proposals and discussions continue operating normally.
            </div>
          )}

          {data.aiConfigured && data.aiStatus === 'pending' && !data.aiSummary && (
            <p className="text-sm text-neutral-500">
              AI summary &amp; categorization are queued for background analysis...
            </p>
          )}

          {data.aiConfigured && data.aiStatus === 'processing' && (
            <p className="text-sm text-primary-600">
              Analyzing proposal details with Gemini...
            </p>
          )}

          {data.aiStatus === 'failed' && !data.aiSummary && (
            <p className="text-xs text-neutral-500">
              AI summary unavailable for this proposal right now.
            </p>
          )}

          {data.aiSummary && (
            <div className="rounded-lg border border-neutral-100 bg-neutral-50/70 p-4">
              <span className="text-[11px] font-semibold uppercase tracking-wider text-neutral-500">
                Executive Summary
              </span>
              <p className="mt-1.5 text-sm leading-relaxed text-neutral-800">
                {data.aiSummary}
              </p>
            </div>
          )}

          {/* Decision Readiness Brief */}
          <div className="border-t border-neutral-100 pt-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-semibold text-neutral-900">
                  Decision Readiness Brief
                </h3>
                <p className="text-xs text-neutral-500">
                  Advisory digest of arguments, risks, and open questions — AI never approves or rejects proposals.
                </p>
              </div>
              {isAdmin &&
                data.aiConfigured &&
                (stage === ProposalStage.DISCUSSION ||
                  stage === ProposalStage.VOTING ||
                  stage === ProposalStage.REVIEW) && (
                  <Button
                    type="button"
                    size="sm"
                    variant="secondary"
                    disabled={readinessMutation.isPending}
                    onClick={handleReadinessBrief}
                  >
                    {readinessMutation.isPending
                      ? 'Queuing...'
                      : readiness
                        ? 'Regenerate Brief'
                        : 'Generate Brief'}
                  </Button>
                )}
            </div>

            {readiness ? (
              <div className="space-y-4 rounded-xl border border-neutral-200/80 bg-neutral-50/40 p-4">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-medium text-neutral-500">
                    Model: {data.readinessBrief?.model}
                  </span>
                  <span
                    className={`rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase ${RISK_STYLES[readiness.riskLevel]}`}
                  >
                    {readiness.riskLevel} risk
                  </span>
                </div>

                <p className="text-sm leading-relaxed text-neutral-800">
                  {readiness.executiveSummary}
                </p>

                <div className="grid grid-cols-1 gap-4 md:grid-cols-3">
                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-success-700">
                      Key Arguments For
                    </h4>
                    {readiness.keyArgumentsFor.length === 0 ? (
                      <p className="mt-1 text-xs text-neutral-400">None identified</p>
                    ) : (
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-neutral-700">
                        {readiness.keyArgumentsFor.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-danger-700">
                      Key Concerns
                    </h4>
                    {readiness.keyConcerns.length === 0 ? (
                      <p className="mt-1 text-xs text-neutral-400">None identified</p>
                    ) : (
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-neutral-700">
                        {readiness.keyConcerns.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>

                  <div>
                    <h4 className="text-xs font-semibold uppercase tracking-wider text-warning-700">
                      Open Questions
                    </h4>
                    {readiness.openQuestions.length === 0 ? (
                      <p className="mt-1 text-xs text-neutral-400">None remaining</p>
                    ) : (
                      <ul className="mt-1.5 list-disc space-y-1 pl-4 text-xs text-neutral-700">
                        {readiness.openQuestions.map((item, idx) => (
                          <li key={idx}>{item}</li>
                        ))}
                      </ul>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-xs text-neutral-500">
                No readiness brief has been generated yet. It runs automatically when a proposal enters Review (or can be generated by an Admin).
              </p>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
