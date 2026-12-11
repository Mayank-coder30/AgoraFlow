'use client';

import { useEffect, useState } from 'react';
import { Modal } from '@/components/ui/modal';
import { Input, Textarea } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { ProposalStage } from '@/types';
import { STAGE_ACTION_LABELS } from './proposal-badges';
import type { TransitionProposalPayload } from '@/lib/api/proposals.api';

interface StageTransitionModalProps {
  isOpen: boolean;
  targetStage: ProposalStage | null;
  defaultQuorum?: number | null;
  defaultThreshold?: number | null;
  isSubmitting?: boolean;
  error?: string | null;
  onClose: () => void;
  onConfirm: (payload: TransitionProposalPayload) => Promise<void> | void;
}

function getDefaultFutureLocalDateTime(): string {
  const future = new Date(Date.now() + 72 * 60 * 60 * 1000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${future.getFullYear()}-${pad(future.getMonth() + 1)}-${pad(future.getDate())}T${pad(future.getHours())}:${pad(future.getMinutes())}`;
}

export function StageTransitionModal({
  isOpen,
  targetStage,
  defaultQuorum,
  defaultThreshold,
  isSubmitting,
  error,
  onClose,
  onConfirm,
}: StageTransitionModalProps) {
  const [votingEndsAt, setVotingEndsAt] = useState(getDefaultFutureLocalDateTime);
  const [quorumPercentage, setQuorumPercentage] = useState(String(defaultQuorum ?? 0));
  const [approvalThreshold, setApprovalThreshold] = useState(String(defaultThreshold ?? 50));
  const [decisionNotes, setDecisionNotes] = useState('');

  useEffect(() => {
    if (isOpen) {
      setVotingEndsAt(getDefaultFutureLocalDateTime());
      setQuorumPercentage(String(defaultQuorum ?? 0));
      setApprovalThreshold(String(defaultThreshold ?? 50));
      setDecisionNotes('');
    }
  }, [isOpen, defaultQuorum, defaultThreshold]);

  if (!targetStage) return null;

  const isVoting = targetStage === ProposalStage.VOTING;
  const isDecision =
    targetStage === ProposalStage.APPROVED ||
    targetStage === ProposalStage.REJECTED;

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!targetStage) return;

    const payload: TransitionProposalPayload = {
      stage: targetStage,
    };

    if (isVoting) {
      payload.votingEndsAt = new Date(votingEndsAt).toISOString();
      payload.quorumPercentage = Number(quorumPercentage) || 0;
      payload.approvalThreshold = Number(approvalThreshold) || 50;
    }

    if (isDecision && decisionNotes.trim()) {
      payload.decisionNotes = decisionNotes.trim();
    }

    await onConfirm(payload);
  }

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={STAGE_ACTION_LABELS[targetStage] ?? `Transition to ${targetStage}`}
      description="Governance transitions are permanently logged in the proposal audit trail."
      size="sm"
    >
      <form onSubmit={handleSubmit} className="space-y-4">
        {error && (
          <div className="rounded-lg border border-danger-200 bg-danger-50 px-3 py-2 text-sm text-danger-700">
            {error}
          </div>
        )}

        {isVoting && (
          <>
            <Input
              id="voting-deadline"
              type="datetime-local"
              label="Voting Deadline"
              value={votingEndsAt}
              onChange={(e) => setVotingEndsAt(e.target.value)}
              required
            />
            <div className="grid grid-cols-2 gap-3">
              <Input
                id="voting-quorum"
                type="number"
                min={0}
                max={100}
                label="Quorum (%)"
                value={quorumPercentage}
                onChange={(e) => setQuorumPercentage(e.target.value)}
              />
              <Input
                id="voting-threshold"
                type="number"
                min={1}
                max={100}
                label="Approval (%)"
                value={approvalThreshold}
                onChange={(e) => setApprovalThreshold(e.target.value)}
              />
            </div>
          </>
        )}

        {isDecision && (
          <Textarea
            id="decision-notes"
            label="Decision Notes (optional)"
            rows={3}
            maxLength={2000}
            placeholder="Summarize rationale or next steps..."
            value={decisionNotes}
            onChange={(e) => setDecisionNotes(e.target.value)}
          />
        )}

        {!isVoting && !isDecision && (
          <p className="text-sm text-neutral-600">
            Confirm moving this proposal to <strong>{targetStage}</strong>?
          </p>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <Button type="button" variant="secondary" onClick={onClose} disabled={isSubmitting}>
            Cancel
          </Button>
          <Button
            type="submit"
            variant={targetStage === ProposalStage.REJECTED ? 'danger' : 'primary'}
            disabled={isSubmitting}
          >
            {isSubmitting ? 'Updating...' : 'Confirm'}
          </Button>
        </div>
      </form>
    </Modal>
  );
}
