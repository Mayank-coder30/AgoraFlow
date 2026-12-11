import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { VotesRepository, VoteTally } from '../repositories/votes.repository';
import { ProposalsService } from '../../proposals/services/proposals.service';
import { ProposalAccessService } from '../../proposals/services/proposal-access.service';
import { OrganizationsService } from '../../organizations/services/organizations.service';
import { MembershipsService } from '../../organizations/services/memberships.service';
import { SubgroupsService } from '../../organizations/services/subgroups.service';
import { Proposal } from '../../proposals/entities/proposal.entity';
import { Organization } from '../../organizations/entities/organization.entity';
import { CastVoteDto } from '../dto';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import {
  EventType,
  GovernanceEventType,
  ProposalStage,
  VoteType,
} from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

export type DecisionRecommendation =
  | 'no_votes'
  | 'quorum_not_met'
  | 'pass'
  | 'fail';

export interface ProposalVotingResults {
  proposalId: string;
  stage: ProposalStage;
  votingStartsAt: string | null;
  votingEndsAt: string | null;
  votes: VoteTally;
  totalVotes: number;
  decisiveVotes: number;
  eligibleVoters: number;
  turnoutPercent: number;
  quorumPercentage: number;
  quorumRequiredVotes: number;
  quorumMet: boolean;
  approvalThreshold: number;
  approvalPercent: number;
  recommendation: DecisionRecommendation;
}

@Injectable()
export class VotingService {
  private readonly logger = new Logger(VotingService.name);

  constructor(
    private readonly votesRepository: VotesRepository,
    @Inject(forwardRef(() => ProposalsService))
    private readonly proposalsService: ProposalsService,
    @Inject(forwardRef(() => ProposalAccessService))
    private readonly accessService: ProposalAccessService,
    @Inject(forwardRef(() => OrganizationsService))
    private readonly organizationsService: OrganizationsService,
    @Inject(forwardRef(() => MembershipsService))
    private readonly membershipsService: MembershipsService,
    @Inject(forwardRef(() => SubgroupsService))
    private readonly subgroupsService: SubgroupsService,
    private readonly eventEmitter: EventEmitter2,
    private readonly dataSource: DataSource,
  ) {}

  async getUserVote(
    proposalId: string,
    organizationId: string,
    userId: string,
    role: string,
  ): Promise<{
    voteType: VoteType | null;
    eligible: boolean;
    updatedAt: Date | null;
  }> {
    let { proposal, memberSubgroupIds } =
      await this.proposalsService.findAccessibleForUser(
        proposalId,
        organizationId,
        userId,
        role,
      );

    if (this.isVotingExpired(proposal)) {
      const closed = await this.proposalsService.closeExpiredVotingProposal(
        proposal.id,
      );
      if (closed) {
        const refreshed = await this.proposalsService.findAccessibleForUser(
          proposalId,
          organizationId,
          userId,
          role,
        );
        proposal = refreshed.proposal;
        memberSubgroupIds = refreshed.memberSubgroupIds;
      }
    }

    const org = await this.organizationsService.findById(organizationId);
    const restrictVoting = Boolean(org?.restrictVotingToSubgroup);
    const eligible = this.accessService.canVoteEligibility(
      role,
      memberSubgroupIds,
      proposal.subgroupId,
      restrictVoting,
    );

    const vote = await this.votesRepository.findUserVote(
      proposalId,
      organizationId,
      userId,
    );

    return {
      voteType: vote?.voteType ?? null,
      eligible,
      updatedAt: vote?.updatedAt ?? null,
    };
  }

  async castVote(
    proposalId: string,
    organizationId: string,
    userId: string,
    role: string,
    dto: CastVoteDto,
  ) {
    const { proposal, memberSubgroupIds } =
      await this.proposalsService.findAccessibleForUser(
        proposalId,
        organizationId,
        userId,
        role,
      );

    if (this.isVotingExpired(proposal)) {
      await this.proposalsService.closeExpiredVotingProposal(proposal.id);
      throw new AppError(
        ErrorCodes.VOTING_DEADLINE_PASSED,
        'Voting has closed and the proposal is now under review',
        409,
      );
    }

    if (proposal.stage !== ProposalStage.VOTING || !proposal.votingEndsAt) {
      throw new AppError(
        ErrorCodes.VOTING_NOT_ACTIVE,
        'Voting is not active for this proposal',
        409,
      );
    }

    const org = await this.organizationsService.findById(organizationId);
    const restrictVoting = Boolean(org?.restrictVotingToSubgroup);

    if (
      !this.accessService.canVote(
        role,
        memberSubgroupIds,
        proposal,
        restrictVoting,
      )
    ) {
      throw new AppError(
        ErrorCodes.VOTE_NOT_ELIGIBLE,
        'You are not eligible to vote on this subgroup-restricted proposal',
        403,
      );
    }

    const { savedVote, previousVoteType } = await this.dataSource.transaction(
      async (manager) => {
        const previous = await this.votesRepository.findUserVote(
          proposalId,
          organizationId,
          userId,
          manager,
        );

        const upserted = await this.votesRepository.upsertVote(
          proposalId,
          organizationId,
          userId,
          dto.voteType,
          manager,
        );

        const eventType = previous
          ? GovernanceEventType.VOTE_CHANGED
          : GovernanceEventType.VOTE_CAST;

        await this.proposalsService.recordGovernanceEvent(
          organizationId,
          proposalId,
          userId,
          eventType,
          previous
            ? { voteType: dto.voteType, previousVoteType: previous.voteType }
            : { voteType: dto.voteType },
          manager,
        );

        return {
          savedVote: upserted,
          previousVoteType: previous?.voteType ?? null,
        };
      },
    );

    const results = await this.computeResults(proposal, organizationId, org);
    const changed = previousVoteType !== null;
    const domainEventType = changed
      ? EventType.VOTE_CHANGED
      : EventType.VOTE_CAST;

    this.logger.log(
      `Vote ${changed ? 'changed' : 'cast'} on proposal ${proposalId} by ${userId}`,
    );

    this.eventEmitter.emit(domainEventType, {
      type: domainEventType,
      payload: {
        entityId: proposalId,
        proposalId,
        title: proposal.title,
        subgroupId: proposal.subgroupId,
        results,
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return {
      voteType: savedVote.voteType,
      updatedAt: savedVote.updatedAt,
      changed,
      results,
    };
  }

  async getResults(
    proposalId: string,
    organizationId: string,
    userId: string,
    role: string,
  ): Promise<ProposalVotingResults> {
    let { proposal } = await this.proposalsService.findAccessibleForUser(
      proposalId,
      organizationId,
      userId,
      role,
    );

    if (this.isVotingExpired(proposal)) {
      const closed = await this.proposalsService.closeExpiredVotingProposal(
        proposal.id,
      );
      if (closed) {
        const refreshed = await this.proposalsService.findAccessibleForUser(
          proposalId,
          organizationId,
          userId,
          role,
        );
        proposal = refreshed.proposal;
      }
    }

    const org = await this.organizationsService.findById(organizationId);
    return this.computeResults(proposal, organizationId, org);
  }

  async getTallyForAi(
    proposalId: string,
    organizationId: string,
  ): Promise<VoteTally> {
    return this.votesRepository.aggregateCounts(proposalId, organizationId);
  }

  private async computeResults(
    proposal: Proposal,
    organizationId: string,
    org: Organization | null,
  ): Promise<ProposalVotingResults> {
    const [votes, eligibleVoters] = await Promise.all([
      this.votesRepository.aggregateCounts(proposal.id, organizationId),
      this.countEligibleVoters(proposal, organizationId, org),
    ]);

    const totalVotes = votes.yes + votes.no + votes.abstain;
    const decisiveVotes = votes.yes + votes.no;
    const turnoutPercent =
      eligibleVoters > 0
        ? Math.min(100, Math.round((totalVotes / eligibleVoters) * 100))
        : 0;

    const quorumPercentage =
      proposal.quorumPercentage ?? org?.defaultQuorumPercentage ?? 0;
    const quorumRequiredVotes =
      quorumPercentage > 0 && eligibleVoters > 0
        ? Math.ceil((eligibleVoters * quorumPercentage) / 100)
        : 0;
    const quorumMet =
      quorumPercentage <= 0 ||
      (eligibleVoters > 0 && totalVotes >= quorumRequiredVotes);

    const approvalThreshold =
      proposal.approvalThreshold ?? org?.defaultApprovalThreshold ?? 50;
    const approvalPercent =
      decisiveVotes > 0 ? Math.round((votes.yes / decisiveVotes) * 100) : 0;

    let recommendation: DecisionRecommendation;
    if (totalVotes === 0 || decisiveVotes === 0) {
      recommendation = quorumPercentage > 0 && !quorumMet ? 'quorum_not_met' : 'no_votes';
    } else if (!quorumMet) {
      recommendation = 'quorum_not_met';
    } else if (approvalPercent >= approvalThreshold) {
      recommendation = 'pass';
    } else {
      recommendation = 'fail';
    }

    return {
      proposalId: proposal.id,
      stage: proposal.stage,
      votingStartsAt: proposal.votingStartsAt
        ? new Date(proposal.votingStartsAt).toISOString()
        : null,
      votingEndsAt: proposal.votingEndsAt
        ? new Date(proposal.votingEndsAt).toISOString()
        : null,
      votes,
      totalVotes,
      decisiveVotes,
      eligibleVoters,
      turnoutPercent,
      quorumPercentage,
      quorumRequiredVotes,
      quorumMet,
      approvalThreshold,
      approvalPercent,
      recommendation,
    };
  }

  private async countEligibleVoters(
    proposal: Proposal,
    organizationId: string,
    org: Organization | null,
  ): Promise<number> {
    if (proposal.subgroupId && org?.restrictVotingToSubgroup) {
      const userIds = await this.subgroupsService.findMemberUserIdsBySubgroup(
        organizationId,
        proposal.subgroupId,
      );
      return userIds.length;
    }

    if (proposal.subgroupId) {
      // Non-restricted subgroup proposal: admins + subgroup members can view & vote;
      // use org member count as denominator fallback or exact subgroup members when restricted.
      return this.membershipsService.countOrgMembers(organizationId);
    }

    return this.membershipsService.countOrgMembers(organizationId);
  }

  private isVotingExpired(proposal: Pick<Proposal, 'stage' | 'votingEndsAt'>): boolean {
    return (
      proposal.stage === ProposalStage.VOTING &&
      Boolean(proposal.votingEndsAt) &&
      new Date(proposal.votingEndsAt!) <= new Date()
    );
  }
}
