import { EventEmitter2 } from '@nestjs/event-emitter';
import { VotingService } from './voting.service';
import { ProposalAccessService } from '../../proposals/services/proposal-access.service';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import {
  EventType,
  GovernanceEventType,
  ProposalStage,
  Role,
  VoteType,
} from '../../../shared/enums';

describe('VotingService', () => {
  let votesRepository: {
    findUserVote: jest.Mock;
    upsertVote: jest.Mock;
    aggregateCounts: jest.Mock;
  };
  let proposalsService: {
    findAccessibleForUser: jest.Mock;
    closeExpiredVotingProposal: jest.Mock;
    recordGovernanceEvent: jest.Mock;
  };
  let organizationsService: { findById: jest.Mock };
  let membershipsService: { countOrgMembers: jest.Mock };
  let subgroupsService: { findMemberUserIdsBySubgroup: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let service: VotingService;

  const futureDate = new Date(Date.now() + 86_400_000);
  const pastDate = new Date(Date.now() - 60_000);

  beforeEach(() => {
    votesRepository = {
      findUserVote: jest.fn(async () => null),
      upsertVote: jest.fn(async (_p, _o, _u, voteType) => ({
        voteType,
        updatedAt: new Date(),
      })),
      aggregateCounts: jest.fn(async () => ({ yes: 3, no: 1, abstain: 0 })),
    };
    proposalsService = {
      findAccessibleForUser: jest.fn(),
      closeExpiredVotingProposal: jest.fn(async () => true),
      recordGovernanceEvent: jest.fn(),
    };
    organizationsService = {
      findById: jest.fn(async () => ({
        id: 'org-1',
        restrictVotingToSubgroup: false,
        defaultQuorumPercentage: 50,
        defaultApprovalThreshold: 60,
      })),
    };
    membershipsService = {
      countOrgMembers: jest.fn(async () => 4),
    };
    subgroupsService = {
      findMemberUserIdsBySubgroup: jest.fn(async () => ['u1', 'u2']),
    };
    eventEmitter = { emit: jest.fn() };
    dataSource = {
      transaction: jest.fn(async (cb) => cb({})),
    };

    service = new VotingService(
      votesRepository as any,
      proposalsService as any,
      new ProposalAccessService(),
      organizationsService as any,
      membershipsService as any,
      subgroupsService as any,
      eventEmitter as unknown as EventEmitter2,
      dataSource as any,
    );
  });

  it('rejects voting when proposal stage is not voting', async () => {
    proposalsService.findAccessibleForUser.mockResolvedValue({
      proposal: {
        id: 'prop-1',
        stage: ProposalStage.DISCUSSION,
        votingEndsAt: null,
        subgroupId: null,
      },
      memberSubgroupIds: [],
    });

    await expect(
      service.castVote('prop-1', 'org-1', 'u1', Role.MEMBER, {
        voteType: VoteType.YES,
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VOTING_NOT_ACTIVE,
      statusCode: 409,
    });
  });

  it('closes expired voting automatically and rejects late ballot', async () => {
    proposalsService.findAccessibleForUser.mockResolvedValue({
      proposal: {
        id: 'prop-1',
        stage: ProposalStage.VOTING,
        votingEndsAt: pastDate,
        subgroupId: null,
      },
      memberSubgroupIds: [],
    });

    await expect(
      service.castVote('prop-1', 'org-1', 'u1', Role.MEMBER, {
        voteType: VoteType.YES,
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VOTING_DEADLINE_PASSED,
      statusCode: 409,
    });
    expect(proposalsService.closeExpiredVotingProposal).toHaveBeenCalledWith(
      'prop-1',
    );
  });

  it('enforces restrictVotingToSubgroup consistently even for admins not in the subgroup', async () => {
    organizationsService.findById.mockResolvedValue({
      id: 'org-1',
      restrictVotingToSubgroup: true,
      defaultQuorumPercentage: 0,
      defaultApprovalThreshold: 50,
    });
    proposalsService.findAccessibleForUser.mockResolvedValue({
      proposal: {
        id: 'prop-1',
        stage: ProposalStage.VOTING,
        votingEndsAt: futureDate,
        subgroupId: 'sg-eng',
      },
      memberSubgroupIds: [],
    });

    await expect(
      service.castVote('prop-1', 'org-1', 'admin-1', Role.ADMIN, {
        voteType: VoteType.YES,
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.VOTE_NOT_ELIGIBLE,
      statusCode: 403,
    });
  });

  it('records vote_cast, computes quorum & pass recommendation, and emits VOTE_CAST', async () => {
    proposalsService.findAccessibleForUser.mockResolvedValue({
      proposal: {
        id: 'prop-1',
        title: 'API Redesign',
        stage: ProposalStage.VOTING,
        votingStartsAt: new Date(),
        votingEndsAt: futureDate,
        subgroupId: null,
        quorumPercentage: 50,
        approvalThreshold: 60,
      },
      memberSubgroupIds: [],
    });

    const response = await service.castVote('prop-1', 'org-1', 'u1', Role.MEMBER, {
      voteType: VoteType.YES,
    });

    expect(response.voteType).toBe(VoteType.YES);
    expect(response.changed).toBe(false);
    expect(response.results).toMatchObject({
      totalVotes: 4,
      eligibleVoters: 4,
      quorumMet: true,
      approvalPercent: 75,
      recommendation: 'pass',
    });
    expect(proposalsService.recordGovernanceEvent).toHaveBeenCalledWith(
      'org-1',
      'prop-1',
      'u1',
      GovernanceEventType.VOTE_CAST,
      { voteType: VoteType.YES },
      expect.anything(),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.VOTE_CAST,
      expect.objectContaining({
        organizationId: 'org-1',
        payload: expect.objectContaining({
          proposalId: 'prop-1',
        }),
      }),
    );
  });

  it('records vote_changed when user updates existing vote', async () => {
    proposalsService.findAccessibleForUser.mockResolvedValue({
      proposal: {
        id: 'prop-1',
        title: 'API Redesign',
        stage: ProposalStage.VOTING,
        votingStartsAt: new Date(),
        votingEndsAt: futureDate,
        subgroupId: null,
        quorumPercentage: 50,
        approvalThreshold: 60,
      },
      memberSubgroupIds: [],
    });
    votesRepository.findUserVote.mockResolvedValue({
      id: 'v1',
      voteType: VoteType.NO,
    });

    const response = await service.castVote('prop-1', 'org-1', 'u1', Role.MEMBER, {
      voteType: VoteType.YES,
    });

    expect(response.changed).toBe(true);
    expect(proposalsService.recordGovernanceEvent).toHaveBeenCalledWith(
      'org-1',
      'prop-1',
      'u1',
      GovernanceEventType.VOTE_CHANGED,
      { voteType: VoteType.YES, previousVoteType: VoteType.NO },
      expect.anything(),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.VOTE_CHANGED,
      expect.anything(),
    );
  });

  it('flags quorum_not_met in results when turnout is below required quorum', async () => {
    votesRepository.aggregateCounts.mockResolvedValue({
      yes: 1,
      no: 0,
      abstain: 0,
    });
    membershipsService.countOrgMembers.mockResolvedValue(10);
    proposalsService.findAccessibleForUser.mockResolvedValue({
      proposal: {
        id: 'prop-1',
        stage: ProposalStage.REVIEW,
        votingStartsAt: new Date(Date.now() - 10_000),
        votingEndsAt: pastDate,
        subgroupId: null,
        quorumPercentage: 50,
        approvalThreshold: 50,
      },
      memberSubgroupIds: [],
    });

    const results = await service.getResults('prop-1', 'org-1', 'u1', Role.MEMBER);

    expect(results.quorumRequiredVotes).toBe(5);
    expect(results.quorumMet).toBe(false);
    expect(results.recommendation).toBe('quorum_not_met');
  });
});
