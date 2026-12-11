import { RealtimeListener } from './realtime.listener';
import { EventType } from '../../../shared/enums';

describe('RealtimeListener', () => {
  let realtimeService: {
    broadcastToOrg: jest.Mock;
    broadcastToUser: jest.Mock;
    broadcastToProposal: jest.Mock;
    broadcastToChatRoom: jest.Mock;
    evictUserFromRooms: jest.Mock;
  };
  let subgroupsService: { findMemberUserIdsBySubgroup: jest.Mock };
  let chatService: {
    findRoomIdsForOrganization: jest.Mock;
    findSubgroupRoomsForOrg: jest.Mock;
  };
  let listener: RealtimeListener;

  beforeEach(() => {
    realtimeService = {
      broadcastToOrg: jest.fn(),
      broadcastToUser: jest.fn(),
      broadcastToProposal: jest.fn(),
      broadcastToChatRoom: jest.fn(),
      evictUserFromRooms: jest.fn(),
    };
    subgroupsService = {
      findMemberUserIdsBySubgroup: jest.fn(async () => ['u-sg-1', 'u-sg-2']),
    };
    chatService = {
      findRoomIdsForOrganization: jest.fn(async () => ['room-g1', 'room-s1']),
      findSubgroupRoomsForOrg: jest.fn(async () => [
        { id: 'room-s1', subgroupId: 'sg-1' },
        { id: 'room-s2', subgroupId: 'sg-2' },
      ]),
    };

    listener = new RealtimeListener(
      realtimeService as any,
      subgroupsService as any,
      chatService as any,
    );
  });

  it('broadcasts org-wide vote tallies to both proposal and org rooms without voter identity', async () => {
    await listener.handleVoteEvent({
      type: EventType.VOTE_CAST,
      organizationId: 'org-1',
      triggeredBy: 'voter-1',
      occurredAt: new Date(),
      payload: {
        entityId: 'prop-1',
        proposalId: 'prop-1',
        subgroupId: null,
        results: { totalVotes: 3 },
      },
    });

    expect(realtimeService.broadcastToProposal).toHaveBeenCalledWith(
      'prop-1',
      EventType.VOTE_CAST,
      expect.objectContaining({ actorId: 'voter-1' }),
    );
    expect(realtimeService.broadcastToOrg).toHaveBeenCalledWith(
      'org-1',
      EventType.VOTE_CAST,
      expect.objectContaining({ actorId: '' }),
    );
  });

  it('restricts subgroup proposal vote tallies to proposal room + eligible subgroup members only', async () => {
    await listener.handleVoteEvent({
      type: EventType.VOTE_CHANGED,
      organizationId: 'org-1',
      triggeredBy: 'u-sg-1',
      occurredAt: new Date(),
      payload: {
        entityId: 'prop-2',
        proposalId: 'prop-2',
        subgroupId: 'sg-9',
        results: { totalVotes: 2 },
      },
    });

    expect(realtimeService.broadcastToOrg).not.toHaveBeenCalled();
    expect(subgroupsService.findMemberUserIdsBySubgroup).toHaveBeenCalledWith(
      'org-1',
      'sg-9',
    );
    expect(realtimeService.broadcastToUser).toHaveBeenCalledTimes(2);
    expect(realtimeService.broadcastToUser).toHaveBeenCalledWith(
      'u-sg-2',
      EventType.VOTE_CHANGED,
      expect.objectContaining({ actorId: '' }),
    );
  });

  it('forwards analytics.report_generated events to the organization room', () => {
    listener.handleAnalyticsEvent({
      type: EventType.ANALYTICS_REPORT_GENERATED,
      organizationId: 'org-1',
      triggeredBy: 'admin-1',
      occurredAt: new Date(),
      payload: { entityId: 'rep-1', windowDays: 30 },
    });

    expect(realtimeService.broadcastToOrg).toHaveBeenCalledWith(
      'org-1',
      EventType.ANALYTICS_REPORT_GENERATED,
      expect.objectContaining({ entityId: 'rep-1' }),
    );
  });

  it('broadcasts chat messages to the chat room and room updates only to authorized recipients', () => {
    listener.handleChatMessageCreated({
      type: EventType.CHAT_MESSAGE_CREATED,
      organizationId: 'org-1',
      triggeredBy: 'u1',
      occurredAt: new Date(),
      payload: {
        entityId: 'msg-1',
        roomId: 'room-s1',
        recipientUserIds: ['u1', 'u2'],
        message: { id: 'msg-1', content: 'Hi team' },
      },
    });

    expect(realtimeService.broadcastToChatRoom).toHaveBeenCalledWith(
      'room-s1',
      EventType.CHAT_MESSAGE_CREATED,
      expect.objectContaining({ entityId: 'msg-1' }),
    );
    expect(realtimeService.broadcastToUser).toHaveBeenCalledTimes(2);
    expect(realtimeService.broadcastToUser).toHaveBeenCalledWith(
      'u2',
      EventType.CHAT_ROOMS_UPDATED,
      expect.objectContaining({ type: EventType.CHAT_ROOMS_UPDATED }),
    );
  });

  it('immediately evicts removed member sockets from org and chat rooms on MEMBER_REMOVED', async () => {
    await listener.handleMemberEvent({
      type: EventType.MEMBER_REMOVED,
      organizationId: 'org-1',
      triggeredBy: 'admin-1',
      occurredAt: new Date(),
      payload: { entityId: 'm-2', userId: 'u-removed' },
    });

    expect(realtimeService.evictUserFromRooms).toHaveBeenCalledWith(
      'u-removed',
      ['org:org-1', 'chat:room-g1', 'chat:room-s1'],
    );
    expect(realtimeService.broadcastToUser).toHaveBeenCalledWith(
      'u-removed',
      EventType.CHAT_ACCESS_REVOKED,
      expect.objectContaining({
        data: { organizationId: 'org-1', roomIds: ['room-g1', 'room-s1'] },
      }),
    );
  });

  it('evicts removed subgroup sockets immediately on MEMBER_SUBGROUPS_UPDATED', async () => {
    await listener.handleMemberEvent({
      type: EventType.MEMBER_SUBGROUPS_UPDATED,
      organizationId: 'org-1',
      triggeredBy: 'admin-1',
      occurredAt: new Date(),
      payload: { entityId: 'm-2', userId: 'u-2', subgroupIds: ['sg-1'] },
    });

    expect(realtimeService.evictUserFromRooms).toHaveBeenCalledWith(
      'u-2',
      ['chat:room-s2'],
    );
    expect(realtimeService.broadcastToUser).toHaveBeenCalledWith(
      'u-2',
      EventType.CHAT_ACCESS_REVOKED,
      expect.objectContaining({
        data: { organizationId: 'org-1', roomIds: ['room-s2'] },
      }),
    );
  });
});
