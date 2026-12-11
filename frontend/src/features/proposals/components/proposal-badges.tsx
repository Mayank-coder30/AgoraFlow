'use client';

import { ProposalPriority, ProposalStage } from '@/types';

const STAGE_STYLES: Record<ProposalStage, { label: string; className: string }> = {
  [ProposalStage.DRAFT]: {
    label: 'Draft',
    className: 'bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200',
  },
  [ProposalStage.SUBMITTED]: {
    label: 'Submitted',
    className: 'bg-primary-50 text-primary-700 ring-1 ring-primary-200',
  },
  [ProposalStage.DISCUSSION]: {
    label: 'Discussion',
    className: 'bg-sky-50 text-sky-700 ring-1 ring-sky-200',
  },
  [ProposalStage.VOTING]: {
    label: 'Voting',
    className: 'bg-purple-50 text-purple-700 ring-1 ring-purple-200',
  },
  [ProposalStage.REVIEW]: {
    label: 'Review',
    className: 'bg-warning-50 text-warning-700 ring-1 ring-warning-200',
  },
  [ProposalStage.APPROVED]: {
    label: 'Approved',
    className: 'bg-success-50 text-success-700 ring-1 ring-success-200',
  },
  [ProposalStage.REJECTED]: {
    label: 'Rejected',
    className: 'bg-danger-50 text-danger-700 ring-1 ring-danger-200',
  },
  [ProposalStage.IMPLEMENTED]: {
    label: 'Implemented',
    className: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200',
  },
};

const PRIORITY_STYLES: Record<ProposalPriority, { label: string; className: string }> = {
  [ProposalPriority.LOW]: {
    label: 'Low',
    className: 'bg-neutral-100 text-neutral-600 ring-1 ring-neutral-200',
  },
  [ProposalPriority.MEDIUM]: {
    label: 'Medium',
    className: 'bg-warning-50 text-warning-700 ring-1 ring-warning-200',
  },
  [ProposalPriority.HIGH]: {
    label: 'High',
    className: 'bg-orange-50 text-orange-700 ring-1 ring-orange-200',
  },
  [ProposalPriority.CRITICAL]: {
    label: 'Critical',
    className: 'bg-danger-50 text-danger-700 ring-1 ring-danger-200',
  },
};

export const STAGE_ACTION_LABELS: Record<ProposalStage, string> = {
  [ProposalStage.DRAFT]: 'Draft',
  [ProposalStage.SUBMITTED]: 'Submit Proposal',
  [ProposalStage.DISCUSSION]: 'Open Discussion',
  [ProposalStage.VOTING]: 'Open Voting',
  [ProposalStage.REVIEW]: 'Close Voting & Review',
  [ProposalStage.APPROVED]: 'Approve Proposal',
  [ProposalStage.REJECTED]: 'Reject Proposal',
  [ProposalStage.IMPLEMENTED]: 'Mark Implemented',
};

export function ProposalStageBadge({ stage }: { stage: ProposalStage }) {
  const cfg = STAGE_STYLES[stage] ?? STAGE_STYLES[ProposalStage.SUBMITTED];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}

export function ProposalPriorityBadge({ priority }: { priority: ProposalPriority }) {
  const cfg = PRIORITY_STYLES[priority] ?? PRIORITY_STYLES[ProposalPriority.MEDIUM];
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-[11px] font-semibold uppercase tracking-wide ${cfg.className}`}
    >
      {cfg.label}
    </span>
  );
}
