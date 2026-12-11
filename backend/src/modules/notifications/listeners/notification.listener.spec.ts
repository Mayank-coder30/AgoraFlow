import { NotificationListener } from './notification.listener';
import { EventType, ProposalStage } from '../../../shared/enums';

describe('NotificationListener (Proposal Subgroup Confidentiality)', () => {
  let notificationsService: { create: jest.Mock };
  let membershipsService: { listOrgMembers: jest.Mock };
  let subgroupsService: { findMemberUserIdsBySubgroup: jest.Mock };
  let listener: NotificationListener;

  beforeEach(() => {
    notificationsService = { create: jest.fn(async (d) => d) };
    membershipsService = {
      listOrgMembers: jest.fn(async () => [
        { userId: 'u1' },
        { userId: 'u2' },
        { userId: 'u3' },
      ]),
    };
    subgroupsService = {
      findMemberUserIdsBySubgroup: jest.fn(async () => ['u1', 'u2']),
    };

    listener = new NotificationListener(
      notificationsService as any,
      membershipsService as any,
      subgroupsService as any,
    );
  });

  it('notifies ONLY eligible subgroup members (excluding author) for subgroup-scoped proposals', async () => {
    await listener.handleProposalCreated({
      type: EventType.PROPOSAL_CREATED,
      organizationId: 'org-1',
      triggeredBy: 'u1',
      occurredAt: new Date(),
      payload: {
        entityId: 'prop-1',
        title: 'Confidential Security RFC',
        stage: ProposalStage.SUBMITTED,
        subgroupId: 'sg-sec',
      },
    });

    expect(subgroupsService.findMemberUserIdsBySubgroup).toHaveBeenCalledWith(
      'org-1',
      'sg-sec',
    );
    expect(membershipsService.listOrgMembers).not.toHaveBeenCalled();
    expect(notificationsService.create).toHaveBeenCalledTimes(1);
    expect(notificationsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'u2',
        entityType: 'proposal',
        entityId: 'prop-1',
      }),
    );
  });

  it('does not notify anyone for draft proposals', async () => {
    await listener.handleProposalCreated({
      type: EventType.PROPOSAL_CREATED,
      organizationId: 'org-1',
      triggeredBy: 'u1',
      occurredAt: new Date(),
      payload: {
        entityId: 'prop-draft',
        title: 'Private Draft',
        stage: ProposalStage.DRAFT,
        subgroupId: null,
      },
    });

    expect(notificationsService.create).not.toHaveBeenCalled();
  });

  it('notifies the proposal creator when an approved proposal is converted into a project', async () => {
    await listener.handleProposalImplemented({
      type: EventType.PROPOSAL_IMPLEMENTED,
      organizationId: 'org-1',
      triggeredBy: 'admin-1',
      occurredAt: new Date(),
      payload: {
        entityId: 'prop-1',
        title: 'SSO Rollout',
        projectId: 'proj-1',
        projectName: 'Enterprise SSO',
        creatorId: 'author-1',
      },
    });

    expect(notificationsService.create).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: 'author-1',
        type: 'proposal_implemented',
        entityType: 'proposal',
        entityId: 'prop-1',
      }),
    );
  });
});
