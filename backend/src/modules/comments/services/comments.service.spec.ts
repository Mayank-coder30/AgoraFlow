import { EventEmitter2 } from '@nestjs/event-emitter';
import { CommentsService } from './comments.service';
import { ProposalAccessService } from '../../proposals/services/proposal-access.service';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import {
  CommentSentiment,
  EventType,
  GovernanceEventType,
  ProposalStage,
  Role,
} from '../../../shared/enums';

describe('CommentsService', () => {
  let commentsRepository: {
    create: jest.Mock;
    findByProposalAndOrg: jest.Mock;
    findByIdAndProposalAndOrg: jest.Mock;
    update: jest.Mock;
    softDelete: jest.Mock;
  };
  let proposalsService: {
    findAccessibleForUser: jest.Mock;
    recordGovernanceEvent: jest.Mock;
  };
  let eventEmitter: { emit: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let service: CommentsService;

  beforeEach(() => {
    commentsRepository = {
      create: jest.fn(async (data) => ({ id: 'c1', ...data })),
      findByProposalAndOrg: jest.fn(),
      findByIdAndProposalAndOrg: jest.fn(),
      update: jest.fn(),
      softDelete: jest.fn(),
    };
    proposalsService = {
      findAccessibleForUser: jest.fn(),
      recordGovernanceEvent: jest.fn(),
    };
    eventEmitter = { emit: jest.fn() };
    dataSource = { transaction: jest.fn(async (cb) => cb({})) };

    service = new CommentsService(
      commentsRepository as any,
      proposalsService as any,
      new ProposalAccessService(),
      eventEmitter as unknown as EventEmitter2,
      dataSource as any,
    );
  });

  it('rejects comments when proposal is not in discussion or voting', async () => {
    proposalsService.findAccessibleForUser.mockResolvedValue({
      proposal: {
        id: 'prop-1',
        creatorId: 'u1',
        stage: ProposalStage.SUBMITTED,
        subgroupId: null,
      },
      memberSubgroupIds: [],
    });

    await expect(
      service.create('prop-1', 'org-1', 'u2', Role.MEMBER, {
        content: 'Too early!',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.DISCUSSION_CLOSED,
      statusCode: 409,
    });
    expect(commentsRepository.create).not.toHaveBeenCalled();
  });

  it('creates comment, records governance event, and emits COMMENT_CREATED', async () => {
    proposalsService.findAccessibleForUser.mockResolvedValue({
      proposal: {
        id: 'prop-1',
        title: 'API Cleanup',
        creatorId: 'u1',
        stage: ProposalStage.DISCUSSION,
        subgroupId: null,
      },
      memberSubgroupIds: [],
    });
    commentsRepository.findByIdAndProposalAndOrg.mockResolvedValue({
      id: 'c1',
      proposalId: 'prop-1',
      organizationId: 'org-1',
      authorId: 'u2',
      content: 'Looks solid.',
      sentiment: CommentSentiment.PENDING,
    });

    const created = await service.create('prop-1', 'org-1', 'u2', Role.MEMBER, {
      content: '  Looks solid.  ',
    });

    expect(created?.content).toBe('Looks solid.');
    expect(proposalsService.recordGovernanceEvent).toHaveBeenCalledWith(
      'org-1',
      'prop-1',
      'u2',
      GovernanceEventType.COMMENT_ADDED,
      { commentId: 'c1' },
      expect.anything(),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.COMMENT_CREATED,
      expect.objectContaining({
        organizationId: 'org-1',
        triggeredBy: 'u2',
        payload: expect.objectContaining({
          proposalId: 'prop-1',
          creatorId: 'u1',
        }),
      }),
    );
  });

  it('prevents members from editing another user comment', async () => {
    proposalsService.findAccessibleForUser.mockResolvedValue({
      proposal: {
        id: 'prop-1',
        creatorId: 'u1',
        stage: ProposalStage.DISCUSSION,
        subgroupId: null,
      },
      memberSubgroupIds: [],
    });
    commentsRepository.findByIdAndProposalAndOrg.mockResolvedValue({
      id: 'c1',
      authorId: 'u3',
      content: 'Other user comment',
    });

    await expect(
      service.update('prop-1', 'c1', 'org-1', 'u2', Role.MEMBER, {
        content: 'Hacked',
      }),
    ).rejects.toMatchObject({
      code: ErrorCodes.INSUFFICIENT_PERMISSION,
      statusCode: 403,
    });
  });
});
