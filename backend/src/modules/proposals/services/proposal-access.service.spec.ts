import { ProposalAccessService } from './proposal-access.service';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { ProposalStage, Role } from '../../../shared/enums';

describe('ProposalAccessService', () => {
  let service: ProposalAccessService;

  beforeEach(() => {
    service = new ProposalAccessService();
  });

  it('hides another user draft proposal with 404', () => {
    expect(() =>
      service.assertCanView('user-2', Role.ADMIN, [], {
        stage: ProposalStage.DRAFT,
        creatorId: 'user-1',
        subgroupId: null,
      }),
    ).toThrow(
      expect.objectContaining({
        code: ErrorCodes.PROPOSAL_NOT_FOUND,
        statusCode: 404,
      }),
    );
  });

  it('blocks non-subgroup members from viewing subgroup-scoped proposals', () => {
    expect(() =>
      service.assertCanView('user-2', Role.MEMBER, ['sg-other'], {
        stage: ProposalStage.SUBMITTED,
        creatorId: 'user-1',
        subgroupId: 'sg-eng',
      }),
    ).toThrow(
      expect.objectContaining({
        code: ErrorCodes.SUBGROUP_ACCESS_DENIED,
        statusCode: 403,
      }),
    );

    expect(() =>
      service.assertCanView('user-2', Role.MEMBER, ['sg-eng'], {
        stage: ProposalStage.SUBMITTED,
        creatorId: 'user-1',
        subgroupId: 'sg-eng',
      }),
    ).not.toThrow();
  });

  it('enforces stage-gated edit and comment permissions', () => {
    expect(
      service.canEditContent('user-1', Role.MEMBER, {
        stage: ProposalStage.SUBMITTED,
        creatorId: 'user-1',
      }),
    ).toBe(true);
    expect(
      service.canEditContent('user-1', Role.MEMBER, {
        stage: ProposalStage.DISCUSSION,
        creatorId: 'user-1',
      }),
    ).toBe(false);
    expect(
      service.canEditContent('admin-1', Role.ADMIN, {
        stage: ProposalStage.APPROVED,
        creatorId: 'user-1',
      }),
    ).toBe(false);

    expect(
      service.canComment('user-2', Role.MEMBER, [], {
        stage: ProposalStage.DISCUSSION,
        creatorId: 'user-1',
        subgroupId: null,
      }),
    ).toBe(true);
    expect(
      service.canComment('user-2', Role.MEMBER, [], {
        stage: ProposalStage.SUBMITTED,
        creatorId: 'user-1',
        subgroupId: null,
      }),
    ).toBe(false);
  });

  it('validates governance state transitions and rejects invalid jumps', () => {
    expect(() =>
      service.assertValidTransition(
        ProposalStage.DRAFT,
        ProposalStage.SUBMITTED,
      ),
    ).not.toThrow();
    expect(() =>
      service.assertValidTransition(
        ProposalStage.SUBMITTED,
        ProposalStage.APPROVED,
      ),
    ).toThrow(
      expect.objectContaining({
        code: ErrorCodes.INVALID_STAGE_TRANSITION,
        statusCode: 409,
      }),
    );
  });
});
