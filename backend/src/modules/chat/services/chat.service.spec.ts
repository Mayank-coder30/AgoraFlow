import { EventEmitter2 } from '@nestjs/event-emitter';
import { ChatService } from './chat.service';
import { ChatRoomType } from '../entities/chat-room.entity';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType } from '../../../shared/enums';

describe('ChatService', () => {
  let chatRepository: {
    ensureGroupRooms: jest.Mock;
    ensureSubgroupRooms: jest.Mock;
    findRoomById: jest.Mock;
    findGroupRoomsByOrgIds: jest.Mock;
    findSubgroupRoomsBySubgroupIds: jest.Mock;
    findRoomsByOrgId: jest.Mock;
    findLastMessagesByRoomIds: jest.Mock;
    findUnreadCountsByRoomIds: jest.Mock;
    findMessageInRoom: jest.Mock;
    findLatestMessageInRoom: jest.Mock;
    listMessages: jest.Mock;
    findByClientMessageId: jest.Mock;
    upsertReadState: jest.Mock;
    deleteSubgroupRoom: jest.Mock;
  };
  let membershipsService: {
    getMembership: jest.Mock;
    listUserMemberships: jest.Mock;
    countByOrganizationIds: jest.Mock;
    countOrgMembers: jest.Mock;
    findUserIdsByOrg: jest.Mock;
  };
  let organizationsService: { findById: jest.Mock };
  let subgroupsService: {
    isUserInSubgroup: jest.Mock;
    findUserSubgroupsAcrossOrgs: jest.Mock;
    countMembersBySubgroupIds: jest.Mock;
    findMemberUserIdsBySubgroup: jest.Mock;
    findByIdAndOrg: jest.Mock;
  };
  let usersService: { findById: jest.Mock };
  let eventEmitter: { emit: jest.Mock };
  let dataSource: { transaction: jest.Mock };
  let service: ChatService;

  beforeEach(() => {
    chatRepository = {
      ensureGroupRooms: jest.fn(async () => undefined),
      ensureSubgroupRooms: jest.fn(async () => undefined),
      findRoomById: jest.fn(),
      findGroupRoomsByOrgIds: jest.fn(async () => []),
      findSubgroupRoomsBySubgroupIds: jest.fn(async () => []),
      findRoomsByOrgId: jest.fn(async () => []),
      findLastMessagesByRoomIds: jest.fn(async () => new Map()),
      findUnreadCountsByRoomIds: jest.fn(async () => new Map()),
      findMessageInRoom: jest.fn(),
      findLatestMessageInRoom: jest.fn(),
      listMessages: jest.fn(async () => ({ items: [], hasMore: false })),
      findByClientMessageId: jest.fn(async () => null),
      upsertReadState: jest.fn(async () => undefined),
      deleteSubgroupRoom: jest.fn(async () => undefined),
    };
    membershipsService = {
      getMembership: jest.fn(),
      listUserMemberships: jest.fn(async () => []),
      countByOrganizationIds: jest.fn(async () => new Map()),
      countOrgMembers: jest.fn(async () => 3),
      findUserIdsByOrg: jest.fn(async () => ['u1', 'u2']),
    };
    organizationsService = {
      findById: jest.fn(async () => ({ id: 'org-1', name: 'Group 1' })),
    };
    subgroupsService = {
      isUserInSubgroup: jest.fn(),
      findUserSubgroupsAcrossOrgs: jest.fn(async () => []),
      countMembersBySubgroupIds: jest.fn(async () => new Map()),
      findMemberUserIdsBySubgroup: jest.fn(async () => ['u1']),
      findByIdAndOrg: jest.fn(async () => ({ id: 'sg-1', name: 'Subgroup 1A' })),
    };
    usersService = {
      findById: jest.fn(async (id: string) => ({
        id,
        firstName: 'Alice',
        lastName: 'Smith',
      })),
    };
    eventEmitter = { emit: jest.fn() };
    dataSource = {
      transaction: jest.fn(async (cb) => {
        const manager = {
          create: jest.fn((_entity, data) => ({
            id: 'msg-1',
            createdAt: new Date('2026-12-10T10:00:00.000Z'),
            updatedAt: new Date('2026-12-10T10:00:00.000Z'),
            ...data,
          })),
          save: jest.fn(async (_entity, data) => data),
          createQueryBuilder: jest.fn(() => ({
            update: jest.fn().mockReturnThis(),
            set: jest.fn().mockReturnThis(),
            where: jest.fn().mockReturnThis(),
            execute: jest.fn(async () => undefined),
          })),
        };
        return cb(manager);
      }),
    };

    service = new ChatService(
      chatRepository as any,
      membershipsService as any,
      organizationsService as any,
      subgroupsService as any,
      usersService as any,
      eventEmitter as unknown as EventEmitter2,
      dataSource as any,
    );
  });

  it('lists all accessible group and subgroup chats across organizations sorted by latest activity', async () => {
    membershipsService.listUserMemberships.mockResolvedValue([
      { organizationId: 'org-1', organization: { id: 'org-1', name: 'Group 1' } },
      { organizationId: 'org-2', organization: { id: 'org-2', name: 'Group 2' } },
    ]);
    subgroupsService.findUserSubgroupsAcrossOrgs.mockResolvedValue([
      { id: 'sg-1a', organizationId: 'org-1', organizationName: 'Group 1', name: 'Subgroup 1A' },
      { id: 'sg-2b', organizationId: 'org-2', organizationName: 'Group 2', name: 'Subgroup 2B' },
    ]);
    chatRepository.findGroupRoomsByOrgIds.mockResolvedValue([
      { id: 'room-g1', organizationId: 'org-1', type: ChatRoomType.GROUP, subgroupId: null, lastMessageAt: new Date('2026-12-10T09:00:00Z'), createdAt: new Date('2026-12-01T00:00:00Z') },
      { id: 'room-g2', organizationId: 'org-2', type: ChatRoomType.GROUP, subgroupId: null, lastMessageAt: null, createdAt: new Date('2026-12-02T00:00:00Z') },
    ]);
    chatRepository.findSubgroupRoomsBySubgroupIds.mockResolvedValue([
      { id: 'room-s1', organizationId: 'org-1', type: ChatRoomType.SUBGROUP, subgroupId: 'sg-1a', lastMessageAt: new Date('2026-12-10T11:00:00Z'), createdAt: new Date('2026-12-01T00:00:00Z') },
      { id: 'room-s2', organizationId: 'org-2', type: ChatRoomType.SUBGROUP, subgroupId: 'sg-2b', lastMessageAt: new Date('2026-12-10T10:00:00Z'), createdAt: new Date('2026-12-01T00:00:00Z') },
    ]);
    membershipsService.countByOrganizationIds.mockResolvedValue(new Map([['org-1', 5], ['org-2', 8]]));
    subgroupsService.countMembersBySubgroupIds.mockResolvedValue(new Map([['sg-1a', 2], ['sg-2b', 4]]));
    chatRepository.findUnreadCountsByRoomIds.mockResolvedValue(new Map([['room-s1', 3]]));

    const rooms = await service.listAccessibleRooms('u1');

    expect(rooms.map((r) => r.id)).toEqual(['room-s1', 'room-s2', 'room-g1', 'room-g2']);
    expect(rooms[0]).toMatchObject({
      name: 'Subgroup 1A',
      type: ChatRoomType.SUBGROUP,
      organizationName: 'Group 1',
      memberCount: 2,
      unreadCount: 3,
    });
  });

  it('denies access to subgroup chat when user is in the organization but not the subgroup', async () => {
    chatRepository.findRoomById.mockResolvedValue({
      id: 'room-s1',
      organizationId: 'org-1',
      type: ChatRoomType.SUBGROUP,
      subgroupId: 'sg-1a',
    });
    membershipsService.getMembership.mockResolvedValue({ id: 'm1', role: 'member' });
    subgroupsService.isUserInSubgroup.mockResolvedValue(false);

    await expect(
      service.listMessages('u-outsider', 'room-s1', {}),
    ).rejects.toMatchObject({
      code: ErrorCodes.CHAT_ACCESS_DENIED,
      statusCode: 403,
    });
  });

  it('denies access immediately when user is removed from the organization', async () => {
    chatRepository.findRoomById.mockResolvedValue({
      id: 'room-g1',
      organizationId: 'org-1',
      type: ChatRoomType.GROUP,
      subgroupId: null,
    });
    membershipsService.getMembership.mockResolvedValue(null);

    await expect(
      service.sendMessage('u-removed', 'room-g1', { content: 'Still here?' }),
    ).rejects.toMatchObject({
      code: ErrorCodes.CHAT_ACCESS_DENIED,
      statusCode: 403,
    });
  });

  it('persists message, updates sender read state, and emits CHAT_MESSAGE_CREATED after commit', async () => {
    chatRepository.findRoomById.mockResolvedValue({
      id: 'room-g1',
      organizationId: 'org-1',
      type: ChatRoomType.GROUP,
      subgroupId: null,
    });
    membershipsService.getMembership.mockResolvedValue({ id: 'm1', role: 'member' });

    const message = await service.sendMessage('u1', 'room-g1', {
      content: '  Hello team!  ',
      clientMessageId: 'client-1',
    });

    expect(message.content).toBe('Hello team!');
    expect(chatRepository.upsertReadState).toHaveBeenCalledWith(
      'room-g1',
      'u1',
      'msg-1',
      expect.any(Date),
      expect.anything(),
    );
    expect(eventEmitter.emit).toHaveBeenCalledWith(
      EventType.CHAT_MESSAGE_CREATED,
      expect.objectContaining({
        organizationId: 'org-1',
        triggeredBy: 'u1',
        payload: expect.objectContaining({
          roomId: 'room-g1',
          recipientUserIds: ['u1', 'u2'],
        }),
      }),
    );
  });

  it('deduplicates messages by clientMessageId without re-broadcasting', async () => {
    chatRepository.findRoomById.mockResolvedValue({
      id: 'room-g1',
      organizationId: 'org-1',
      type: ChatRoomType.GROUP,
      subgroupId: null,
    });
    membershipsService.getMembership.mockResolvedValue({ id: 'm1', role: 'member' });
    chatRepository.findByClientMessageId.mockResolvedValue({
      id: 'msg-existing',
      chatRoomId: 'room-g1',
      organizationId: 'org-1',
      senderId: 'u1',
      content: 'Hello',
      clientMessageId: 'client-1',
      createdAt: new Date('2026-12-10T10:00:00Z'),
      updatedAt: new Date('2026-12-10T10:00:00Z'),
    });

    const res = await service.sendMessage('u1', 'room-g1', {
      content: 'Hello',
      clientMessageId: 'client-1',
    });

    expect(res.id).toBe('msg-existing');
    expect(eventEmitter.emit).not.toHaveBeenCalled();
  });
});
