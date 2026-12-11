import { EventEmitter2 } from '@nestjs/event-emitter';
import { ProposalsService } from './proposals.service';
import { ProposalAccessService } from './proposal-access.service';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import {
  EventType,
  GovernanceEventType,
  ProposalStage,
  Role,
} from '../../../shared/enums';

describe('ProposalsService', () => {
  let proposalsRepository: {
    create: jest.Mock;
    findByOrg: jest.Mock;
    findByIdAndOrg: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
    closeExpiredVotingAtomic: jest.Mock;
    findExpiredActiveVotingIds: jest.Mock;
  };
  let governanceEventsRepository: {
    create: jest.Mock;
    findByProposalAndOrg: jest.Mock;
  };
  let subgroupsService: {
    findByIdAndOrg: jest.Mock;
    getUserSubgroupIds: jest.Mock;
    isUserInSubgroup: jest.Mock;
  };
  let organizationsService: { findById: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let queueService: { addJob: jest.Mock };
  let service: ProposalsService;

  beforeEach(() => {
    proposalsRepository = {
      create: jest.fn(async (data) => ({ id: 'prop-1', ...data })),
      findByOrg: jest.fn(),
      findByIdAndOrg: jest.fn(),
      update: jest.fn(),
      softDelete: jest.fn(),
      closeExpiredVotingAtomic: jest.fn(),
      findExpiredActiveVotingIds: jest.fn(async () => []),
    };
    governanceEventsRepository = {
      create: jest.fn(async (data) => ({ id: 'ge-1', ...data })),
      findByProposalAndOrg: jest.fn(),
    };
    subgroupsService = {
      findByIdAndOrg: jest.fn(),
      getUserSubgroupIds: jest.fn(async () => []),
      isUserInSubgroup: jest.fn(),
    };
    organizationsService = {
      findById: jest.fn(async () => ({
        id: 'org-1',
        defaultQuorumPercentage: 25,
        defaultApprovalThreshold: 60,
      })),
    };
    eventEmitter = { emit: jest.fn() };
    dataSource = {
      transaction: jest.fn(async (cb) => cb({})),
    };
    queueService = {
      addJob: jest.fn(async () => undefined),
    };

    service = new ProposalsService(
      proposalsRepository as any,
      governanceEventsRepository as any,
      new ProposalAccessService(),
      subgroupsService as any,
      organizationsService as any,
      eventEmitter as unknown as EventEmitter2,
      dataSource as any,
      queueService as any,
    );
  });

  it('rejects subgroup belonging to another organization', async () => {
    subgroupsService.findByIdAndOrg.mockResolvedValue(null);

    await expect(
      service.create('org-1', 'u1', Role.ADMIN, {
        title: 'Cross org proposal',
        description: 'Details',
        subgroupId: 'sg-foreign',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.INVALID_SUBGROUP,
      statusCode: 400,
    });
  });

  it('rejects non-admin creating a proposal for a subgroup they do not belong to', async () => {
    subgroupsService.findByIdAndOrg.mockResolvedValue({
      id: 'sg-eng',
      name: 'Engineering',
    });
    subgroupsService.isUserInSubgroup.mockResolvedValue(false);

    await expect(
      service.create('org-1', 'u1', Role.MEMBER, {
        title: 'Eng proposal',
        description: 'Details',
        subgroupId: 'sg-eng',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.SUBGROUP_ACCESS_DENIED,
      statusCode: 403,
    });
  });

  it('creates draft without emitting org-wide PROPOSAL_CREATED event', async () => {
    proposalsRepository.findByIdAndOrg.mockResolvedValue({
      id: 'prop-1',
      organizationId: 'org-1',
      creatorId: 'u1',
      title: 'Draft Idea',
      stage: ProposalStage.DRAFT,
      subgroupId: null,
    });

    await service.create('org-1', 'u1', Role.MEMBER, {
      title: 'Draft Idea',
      description: 'Still writing',
      stage: ProposalStage.DRAFT,
    });

    expect(governanceEventsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        eventType: GovernanceEventType.PROPOSAL_CREATED,
        proposalId: 'prop-1',
      }),
      expect.anything(),
    );
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });

  it('prevents non-admin from advancing submitted proposal to discussion', async () => {
    proposalsRepository.findByIdAndOrg.mockResolvedValue({
      id: 'prop-1',
      organizationId: 'org-1',
      creatorId: 'u1',
      stage: ProposalStage.SUBMITTED,
      subgroupId: null,
    });

    await expect(
      service.transition('prop-1', 'org-1', 'u1', Role.MEMBER, {
        stage: ProposalStage.DISCUSSION,
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.INSUFFICIENT_PERMISSION,
      statusCode: 403,
    });
  });

  it('transitions discussion → voting with org defaults and emits PROPOSAL_STAGE_CHANGED', async () => {
    const initial = {
      id: 'prop-1',
      organizationId: 'org-1',
      creatorId: 'u2',
      title: 'Adopt Kubernetes',
      stage: ProposalStage.DISCUSSION,
      subgroupId: null,
      quorumPercentage: null,
      approvalThreshold: null,
    };
    const futureIso = new Date(Date.now() + 86_400_000).toISOString();
    proposalsRepository.findByIdAndOrg
      .mockResolvedValueOnce(initial)
      .mockResolvedValueOnce({
        ...initial,
        stage: ProposalStage.VOTING,
        votingEndsAt: new Date(futureIso),
        quorumPercentage: 25,
        approvalThreshold: 60,
      });

    const result = await service.transition('prop-1', 'org-1', 'admin-1', Role.ADMIN, {
      stage: ProposalStage.VOTING,
      votingEndsAt: futureIso,
    });

    expect(proposalsRepository.update).toHaveBeenCalledWith(
      'prop-1',
      'org-1',
      expect.objectContaining({
        stage: ProposalStage.VOTING,
        quorumPercentage: 25,
        approvalThreshold: 60,
      }),
      expect.anything(),
    );
    expect(result.stage).toBe(ProposalStage.VOTING);
    expect(queueService.addJob).toHaveBeenCalledWith(
      'governance:close-voting',
      { proposalId: 'prop-1', organizationId: 'org-1' },
      expect.objectContaining({
        jobId: 'close-voting-prop-1',
        delay: expect.any(Number),
      }),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.PROPOSAL_STAGE_CHANGED,
      expect.objectContaining({
        organizationId: 'org-1',
        payload: expect.objectContaining({
          from: ProposalStage.DISCUSSION,
          to: ProposalStage.VOTING,
        }),
      }),
    );
  });

  it('closes expired voting atomically once and records system stage_changed event', async () => {
    proposalsRepository.closeExpiredVotingAtomic.mockResolvedValueOnce({
      id: 'prop-1',
      organizationId: 'org-1',
      subgroupId: null,
      creatorId: 'u2',
      title: 'Expired Poll',
      votingEndsAt: new Date(Date.now() - 1000),
    });

    const closed = await service.closeExpiredVotingProposal('prop-1');
    expect(closed).toBe(true);
    expect(governanceEventsRepository.create).toHaveBeenCalledWith(
      expect.objectContaining({
        actorId: null,
        eventType: GovernanceEventType.STAGE_CHANGED,
        metadata: expect.objectContaining({
          from: ProposalStage.VOTING,
          to: ProposalStage.REVIEW,
          reason: 'voting_deadline_reached',
        }),
      }),
      expect.anything(),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.PROPOSAL_STAGE_CHANGED,
      expect.objectContaining({
        payload: expect.objectContaining({ reason: 'voting_deadline_reached' }),
      }),
    );

    proposalsRepository.closeExpiredVotingAtomic.mockResolvedValueOnce(null);
    const secondTry = await service.closeExpiredVotingProposal('prop-1');
    expect(secondTry).toBe(false);
  });
});
