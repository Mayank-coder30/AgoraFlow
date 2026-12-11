import { Injectable } from '@nestjs/common';
import { Proposal } from '../entities/proposal.entity';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import {
  PROPOSAL_STAGE_TRANSITIONS,
  ProposalStage,
  Role,
} from '../../../shared/enums';

export interface ProposalPermissions {
  canEdit: boolean;
  canManageStage: boolean;
  canDelete: boolean;
  canComment: boolean;
  canVote: boolean;
  allowedTransitions: ProposalStage[];
}

const PRE_DECISION_EDITABLE_STAGES = new Set<ProposalStage>([
  ProposalStage.DRAFT,
  ProposalStage.SUBMITTED,
  ProposalStage.DISCUSSION,
  ProposalStage.VOTING,
  ProposalStage.REVIEW,
]);

const COMMENTABLE_STAGES = new Set<ProposalStage>([
  ProposalStage.DISCUSSION,
  ProposalStage.VOTING,
]);

@Injectable()
export class ProposalAccessService {
  canAccessSubgroup(
    role: string,
    memberSubgroupIds: string[],
    subgroupId: string | null | undefined,
    { allowAdmin = true }: { allowAdmin?: boolean } = {},
  ): boolean {
    if (!subgroupId) return true;
    if (allowAdmin && role === Role.ADMIN) return true;
    return memberSubgroupIds.includes(subgroupId);
  }

  assertCanView(
    userId: string,
    role: string,
    memberSubgroupIds: string[],
    proposal: Pick<Proposal, 'stage' | 'creatorId' | 'subgroupId'>,
  ): void {
    if (proposal.stage === ProposalStage.DRAFT && proposal.creatorId !== userId) {
      throw new AppError(
        ErrorCodes.PROPOSAL_NOT_FOUND,
        'Proposal not found',
        404,
      );
    }

    if (!this.canAccessSubgroup(role, memberSubgroupIds, proposal.subgroupId)) {
      throw new AppError(
        ErrorCodes.SUBGROUP_ACCESS_DENIED,
        'You do not have access to proposals in this subgroup',
        403,
      );
    }
  }

  canEditContent(
    userId: string,
    role: string,
    proposal: Pick<Proposal, 'stage' | 'creatorId'>,
  ): boolean {
    if (!PRE_DECISION_EDITABLE_STAGES.has(proposal.stage)) {
      return false;
    }
    if (role === Role.ADMIN) {
      return proposal.stage !== ProposalStage.DRAFT || proposal.creatorId === userId;
    }
    return (
      proposal.creatorId === userId &&
      (proposal.stage === ProposalStage.DRAFT ||
        proposal.stage === ProposalStage.SUBMITTED)
    );
  }

  canDeleteProposal(
    userId: string,
    role: string,
    proposal: Pick<Proposal, 'stage' | 'creatorId'>,
  ): boolean {
    if (proposal.stage === ProposalStage.DRAFT) {
      return proposal.creatorId === userId;
    }
    return role === Role.ADMIN;
  }

  canComment(
    userId: string,
    role: string,
    memberSubgroupIds: string[],
    proposal: Pick<Proposal, 'stage' | 'creatorId' | 'subgroupId'>,
  ): boolean {
    if (!COMMENTABLE_STAGES.has(proposal.stage)) return false;
    return this.canAccessSubgroup(role, memberSubgroupIds, proposal.subgroupId);
  }

  canVoteEligibility(
    role: string,
    memberSubgroupIds: string[],
    subgroupId: string | null | undefined,
    restrictVotingToSubgroup: boolean,
  ): boolean {
    if (subgroupId && restrictVotingToSubgroup) {
      return this.canAccessSubgroup(role, memberSubgroupIds, subgroupId, {
        allowAdmin: false,
      });
    }
    return this.canAccessSubgroup(role, memberSubgroupIds, subgroupId);
  }

  canVote(
    role: string,
    memberSubgroupIds: string[],
    proposal: Pick<Proposal, 'stage' | 'subgroupId'> & {
      votingEndsAt?: Date | null;
    },
    restrictVotingToSubgroup: boolean,
  ): boolean {
    if (proposal.stage !== ProposalStage.VOTING) return false;
    if (!proposal.votingEndsAt || new Date(proposal.votingEndsAt) <= new Date()) {
      return false;
    }
    return this.canVoteEligibility(
      role,
      memberSubgroupIds,
      proposal.subgroupId,
      restrictVotingToSubgroup,
    );
  }

  getAllowedTransitions(
    userId: string,
    role: string,
    proposal: Pick<Proposal, 'stage' | 'creatorId'>,
  ): ProposalStage[] {
    const candidates = PROPOSAL_STAGE_TRANSITIONS[proposal.stage] ?? [];
    if (proposal.stage === ProposalStage.DRAFT) {
      return proposal.creatorId === userId ? [...candidates] : [];
    }
    if (role === Role.ADMIN) {
      return [...candidates];
    }
    return [];
  }

  assertValidTransition(currentStage: ProposalStage, nextStage: ProposalStage): void {
    const allowed = PROPOSAL_STAGE_TRANSITIONS[currentStage] ?? [];
    if (!allowed.includes(nextStage)) {
      throw new AppError(
        ErrorCodes.INVALID_STAGE_TRANSITION,
        `A proposal cannot move from ${currentStage} to ${nextStage}`,
        409,
      );
    }
  }

  parseFutureDeadline(value: string | undefined): Date {
    if (!value) {
      throw new AppError(
        ErrorCodes.INVALID_VOTING_DEADLINE,
        'A future voting deadline is required when opening voting',
        400,
      );
    }
    const deadline = new Date(value);
    if (Number.isNaN(deadline.getTime()) || deadline <= new Date()) {
      throw new AppError(
        ErrorCodes.INVALID_VOTING_DEADLINE,
        'Voting deadline must be a valid future date',
        400,
      );
    }
    return deadline;
  }

  computePermissions(
    userId: string,
    role: string,
    memberSubgroupIds: string[],
    proposal: Pick<Proposal, 'stage' | 'creatorId' | 'subgroupId'> & {
      votingEndsAt?: Date | null;
    },
    restrictVotingToSubgroup = false,
  ): ProposalPermissions {
    const allowedTransitions = this.getAllowedTransitions(userId, role, proposal);
    return {
      canEdit: this.canEditContent(userId, role, proposal),
      canManageStage: allowedTransitions.length > 0,
      canDelete: this.canDeleteProposal(userId, role, proposal),
      canComment: this.canComment(userId, role, memberSubgroupIds, proposal),
      canVote: this.canVote(
        role,
        memberSubgroupIds,
        proposal,
        restrictVotingToSubgroup,
      ),
      allowedTransitions,
    };
  }
}
