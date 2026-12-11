'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter } from 'next/navigation';
import {
  useDeleteProposal,
  useProposal,
  useProposalRoom,
  useTransitionProposal,
  useUpdateProposal,
} from '@/features/proposals/hooks/useProposals';
import {
  useCurrentOrganization,
  useCurrentOrgRole,
} from '@/features/organizations/hooks/useOrganizations';
import { ConvertProposalModal } from '@/features/proposals/components/convert-proposal-modal';
import { ProposalStage, Role } from '@/types';
import { useAuthStore } from '@/store/auth.store';
import {
  ProposalPriorityBadge,
  ProposalStageBadge,
  STAGE_ACTION_LABELS,
} from '@/features/proposals/components/proposal-badges';
import { ProposalComments } from '@/features/proposals/components/proposal-comments';
import { ProposalTimeline } from '@/features/proposals/components/proposal-timeline';
import { ProposalVotingPanel } from '@/features/proposals/components/proposal-voting-panel';
import { ProposalAiCard } from '@/features/proposals/components/proposal-ai-card';
import { ProposalProjectSuggestionCard } from '@/features/proposals/components/proposal-project-suggestion-card';
import { AttachmentsPanel } from '@/features/attachments/components/attachments-panel';
import { ProposalForm } from '@/features/proposals/components/proposal-form';
import { StageTransitionModal } from '@/features/proposals/components/stage-transition-modal';
import { Modal } from '@/components/ui/modal';
import { Button } from '@/components/ui/button';
import { ErrorState } from '@/components/ui/error-state';
import { IconChevronLeft } from '@/components/icons';
import { useToast } from '@/components/toast';
import { getErrorMessage } from '@/lib/utils/error-messages';
import type { TransitionProposalPayload, UpdateProposalPayload } from '@/lib/api/proposals.api';
import { formatRelative } from '@/lib/utils';

export default function ProposalDetailPage() {
  const { id } = useParams<{ id: string }>();
  const router = useRouter();
  const toast = useToast();
  const currentOrgId = useAuthStore((s) => s.currentOrganizationId);
  const { data: currentOrg } = useCurrentOrganization();
  const currentRole = useCurrentOrgRole();
  const isAdmin = currentRole === Role.ADMIN;

  const { data: proposal, isLoading, isError, error, refetch } = useProposal(id);
  useProposalRoom(id, currentOrgId);

  const updateProposal = useUpdateProposal();
  const transitionProposal = useTransitionProposal();
  const deleteProposal = useDeleteProposal();

  const [showEditModal, setShowEditModal] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [transitionTarget, setTransitionTarget] = useState<ProposalStage | null>(null);
  const [transitionError, setTransitionError] = useState<string | null>(null);
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [showQuickConvert, setShowQuickConvert] = useState(false);

  if (isLoading) {
    return (
      <div className="mx-auto max-w-5xl space-y-6">
        <div className="h-36 animate-pulse rounded-2xl border border-neutral-200 bg-white" />
        <div className="h-64 animate-pulse rounded-2xl border border-neutral-200 bg-white" />
      </div>
    );
  }

  if (isError || !proposal) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <Link
          href="/proposals"
          className="inline-flex items-center gap-1 text-sm font-medium text-neutral-500 hover:text-neutral-800"
        >
          <IconChevronLeft className="h-4 w-4" />
          Back to Proposals
        </Link>
        <ErrorState
          message={error ? getErrorMessage(error as Error) : 'Proposal not found.'}
          onRetry={refetch}
        />
      </div>
    );
  }

  const creatorName = proposal.creator
    ? `${proposal.creator.firstName} ${proposal.creator.lastName}`.trim() ||
      proposal.creator.email
    : 'Member';
  const { permissions } = proposal;

  async function handleEdit(payload: UpdateProposalPayload) {
    setEditError(null);
    try {
      await updateProposal.mutateAsync({ id: proposal!.id, payload });
      setShowEditModal(false);
      toast.success({ title: 'Proposal updated' });
    } catch (err) {
      const msg = getErrorMessage(err as Error);
      setEditError(msg);
      toast.error({ title: msg });
    }
  }

  async function handleTransition(payload: TransitionProposalPayload) {
    setTransitionError(null);
    try {
      await transitionProposal.mutateAsync({ id: proposal!.id, payload });
      setTransitionTarget(null);
      toast.success({ title: `Proposal moved to ${payload.stage}` });
    } catch (err) {
      const msg = getErrorMessage(err as Error);
      setTransitionError(msg);
      toast.error({ title: msg });
    }
  }

  async function handleDelete() {
    try {
      await deleteProposal.mutateAsync(proposal!.id);
      toast.success({ title: 'Proposal deleted' });
      router.push('/proposals');
    } catch (err) {
      toast.error({ title: getErrorMessage(err as Error) });
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <Link
        href="/proposals"
        className="inline-flex items-center gap-1 text-sm font-medium text-neutral-500 hover:text-neutral-800"
      >
        <IconChevronLeft className="h-4 w-4" />
        Back to Proposals
      </Link>

      {/* Proposal Header */}
      <header className="rounded-2xl border border-neutral-200 bg-white p-6 shadow-xs">
        <div className="flex flex-wrap items-center gap-2">
          <ProposalStageBadge stage={proposal.stage} />
          <ProposalPriorityBadge priority={proposal.priorityLevel} />
          {proposal.subgroup ? (
            <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-700">
              Subgroup: {proposal.subgroup.name}
            </span>
          ) : (
            <span className="rounded-full bg-neutral-100 px-2.5 py-0.5 text-[11px] font-medium text-neutral-600">
              Organization-wide
            </span>
          )}
        </div>

        <h1 className="mt-3 text-2xl font-bold tracking-tight text-neutral-900">
          {proposal.title}
        </h1>

        <div className="mt-2 flex flex-wrap items-center gap-4 text-xs text-neutral-500">
          <span>Created by {creatorName}</span>
          <span>{formatRelative(proposal.createdAt)}</span>
          {proposal.votingEndsAt && (
            <span>
              Voting deadline: {new Date(proposal.votingEndsAt).toLocaleString()}
            </span>
          )}
        </div>

        {proposal.decisionNotes && (
          <div className="mt-4 rounded-lg border border-neutral-200 bg-neutral-50 px-4 py-3 text-sm text-neutral-700">
            <span className="font-semibold text-neutral-900">Decision note: </span>
            {proposal.decisionNotes}
          </div>
        )}

        {proposal.linkedProject && (
          <div className="mt-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-primary-200 bg-primary-50/70 px-4 py-3 text-sm">
            <div>
              <p className="font-semibold text-primary-950">
                Execution Project: {proposal.linkedProject.name}
              </p>
              <p className="text-xs text-primary-800">
                This approved proposal has been converted into an active execution project.
              </p>
            </div>
            <Link href={`/projects/${proposal.linkedProject.id}`}>
              <Button type="button" size="sm">
                Open Project Board
              </Button>
            </Link>
          </div>
        )}
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3">
        {/* Main Column */}
        <div className="space-y-6 lg:col-span-2">
          <section className="rounded-xl border border-neutral-200 bg-white p-6 shadow-xs space-y-5">
            <div>
              <h2 className="text-sm font-semibold uppercase tracking-wider text-neutral-500">
                Summary &amp; Proposed Solution
              </h2>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-neutral-800">
                {proposal.description}
              </p>
            </div>

            {proposal.problemStatement && (
              <div className="border-t border-neutral-100 pt-4">
                <h3 className="text-sm font-semibold text-neutral-900">
                  Problem Statement
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-neutral-700">
                  {proposal.problemStatement}
                </p>
              </div>
            )}

            {proposal.expectedBenefits && (
              <div className="border-t border-neutral-100 pt-4">
                <h3 className="text-sm font-semibold text-neutral-900">
                  Expected Benefits
                </h3>
                <p className="mt-1.5 whitespace-pre-wrap text-sm leading-relaxed text-neutral-700">
                  {proposal.expectedBenefits}
                </p>
              </div>
            )}

            {(proposal.estimatedCost || proposal.estimatedImpact) && (
              <div className="grid grid-cols-1 gap-4 border-t border-neutral-100 pt-4 sm:grid-cols-2">
                {proposal.estimatedCost && (
                  <div>
                    <span className="text-xs font-medium text-neutral-500">
                      Estimated Cost / Effort
                    </span>
                    <p className="mt-0.5 text-sm font-medium text-neutral-900">
                      {proposal.estimatedCost}
                    </p>
                  </div>
                )}
                {proposal.estimatedImpact && (
                  <div>
                    <span className="text-xs font-medium text-neutral-500">
                      Estimated Impact
                    </span>
                    <p className="mt-0.5 text-sm font-medium text-neutral-900">
                      {proposal.estimatedImpact}
                    </p>
                  </div>
                )}
              </div>
            )}
          </section>

          <AttachmentsPanel entityType="proposal" entityId={proposal.id} />

          <ProposalAiCard proposalId={proposal.id} stage={proposal.stage} />

          <ProposalProjectSuggestionCard proposal={proposal} />

          {(proposal.stage === ProposalStage.VOTING ||
            proposal.stage === ProposalStage.REVIEW ||
            proposal.stage === ProposalStage.APPROVED ||
            proposal.stage === ProposalStage.REJECTED ||
            proposal.stage === ProposalStage.IMPLEMENTED) && (
            <ProposalVotingPanel
              proposalId={proposal.id}
              stage={proposal.stage}
              canVote={permissions.canVote}
              votingEndsAt={proposal.votingEndsAt}
            />
          )}

          <ProposalComments
            proposalId={proposal.id}
            canComment={permissions.canComment}
            stageLabel={proposal.stage}
          />
        </div>

        {/* Sidebar Column */}
        <div className="space-y-6">
          {(permissions.canManageStage || permissions.canEdit || permissions.canDelete) && (
            <section className="rounded-xl border border-neutral-200 bg-white p-5 shadow-xs space-y-3">
              <h2 className="text-sm font-semibold text-neutral-900">
                Governance Actions
              </h2>

              {permissions.allowedTransitions.length > 0 && (
                <div className="space-y-2">
                  {permissions.allowedTransitions.map((nextStage) => (
                    <Button
                      key={nextStage}
                      className="w-full"
                      size="sm"
                      variant={
                        nextStage === ProposalStage.REJECTED
                          ? 'danger'
                          : nextStage === ProposalStage.APPROVED ||
                              nextStage === ProposalStage.SUBMITTED
                            ? 'primary'
                            : 'secondary'
                      }
                      onClick={() => {
                        setTransitionError(null);
                        setTransitionTarget(nextStage);
                      }}
                    >
                      {STAGE_ACTION_LABELS[nextStage] ?? `Move to ${nextStage}`}
                    </Button>
                  ))}
                </div>
              )}

              {isAdmin &&
                proposal.stage === ProposalStage.APPROVED &&
                !proposal.linkedProject && (
                  <Button
                    type="button"
                    className="w-full"
                    size="sm"
                    onClick={() => setShowQuickConvert(true)}
                  >
                    Convert to Project
                  </Button>
                )}

              {(permissions.canEdit || permissions.canDelete) && (
                <div className="flex gap-2 border-t border-neutral-100 pt-3">
                  {permissions.canEdit && (
                    <Button
                      type="button"
                      variant="secondary"
                      size="sm"
                      className="flex-1"
                      onClick={() => {
                        setEditError(null);
                        setShowEditModal(true);
                      }}
                    >
                      Edit
                    </Button>
                  )}
                  {permissions.canDelete && (
                    <Button
                      type="button"
                      variant="danger"
                      size="sm"
                      className="flex-1"
                      onClick={() => setShowDeleteModal(true)}
                    >
                      Delete
                    </Button>
                  )}
                </div>
              )}
            </section>
          )}

          <ProposalTimeline proposalId={proposal.id} />
        </div>
      </div>

      {/* Edit Modal */}
      <Modal
        isOpen={showEditModal}
        onClose={() => setShowEditModal(false)}
        title="Edit Proposal"
        size="lg"
      >
        <ProposalForm
          mode="edit"
          initialValues={{
            title: proposal.title,
            description: proposal.description,
            problemStatement: proposal.problemStatement ?? '',
            expectedBenefits: proposal.expectedBenefits ?? '',
            priorityLevel: proposal.priorityLevel,
            estimatedCost: proposal.estimatedCost ?? '',
            estimatedImpact: proposal.estimatedImpact ?? '',
            subgroupId: proposal.subgroupId ?? '',
          }}
          isSubmitting={updateProposal.isPending}
          serverError={editError}
          onCancel={() => setShowEditModal(false)}
          onSubmitEdit={handleEdit}
        />
      </Modal>

      {/* Stage Transition Modal */}
      <StageTransitionModal
        isOpen={!!transitionTarget}
        targetStage={transitionTarget}
        defaultQuorum={proposal.quorumPercentage ?? currentOrg?.defaultQuorumPercentage}
        defaultThreshold={proposal.approvalThreshold ?? currentOrg?.defaultApprovalThreshold}
        isSubmitting={transitionProposal.isPending}
        error={transitionError}
        onClose={() => setTransitionTarget(null)}
        onConfirm={handleTransition}
      />

      {/* Delete Confirmation Modal */}
      <Modal
        isOpen={showDeleteModal}
        onClose={() => setShowDeleteModal(false)}
        title="Delete Proposal"
        description="Are you sure you want to delete this proposal? This action cannot be undone from the workspace."
        size="sm"
      >
        <div className="flex justify-end gap-2 pt-2">
          <Button
            type="button"
            variant="secondary"
            onClick={() => setShowDeleteModal(false)}
            disabled={deleteProposal.isPending}
          >
            Cancel
          </Button>
          <Button
            type="button"
            variant="danger"
            disabled={deleteProposal.isPending}
            onClick={handleDelete}
          >
            {deleteProposal.isPending ? 'Deleting...' : 'Delete Proposal'}
          </Button>
        </div>
      </Modal>

      <ConvertProposalModal
        isOpen={showQuickConvert}
        onClose={() => setShowQuickConvert(false)}
        proposal={proposal}
        suggestion={null}
      />
    </div>
  );
}
