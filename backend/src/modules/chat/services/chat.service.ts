import { Inject, Injectable, Logger, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource } from 'typeorm';
import { ChatRepository } from '../repositories/chat.repository';
import { ChatMessage } from '../entities/chat-message.entity';
import { ChatRoom, ChatRoomType } from '../entities/chat-room.entity';
import { MembershipsService } from '../../organizations/services/memberships.service';
import { OrganizationsService } from '../../organizations/services/organizations.service';
import { SubgroupsService } from '../../organizations/services/subgroups.service';
import { UsersService } from '../../users/services/users.service';
import { ListChatMessagesDto, SendChatMessageDto } from '../dto';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

export interface ChatMessageResponse {
  id: string;
  chatRoomId: string;
  organizationId: string;
  senderId: string;
  sender: {
    id: string;
    firstName: string;
    lastName: string;
  };
  content: string;
  clientMessageId: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface ChatRoomSummaryResponse {
  id: string;
  type: ChatRoomType;
  organizationId: string;
  organizationName: string;
  subgroupId: string | null;
  name: string;
  memberCount: number;
  unreadCount: number;
  lastMessage: {
    id: string;
    content: string;
    senderId: string;
    senderName: string;
    createdAt: string;
  } | null;
  lastMessageAt: string | null;
  createdAt: string;
}

@Injectable()
export class ChatService {
  private readonly logger = new Logger(ChatService.name);

  constructor(
    private readonly chatRepository: ChatRepository,
    @Inject(forwardRef(() => MembershipsService))
    private readonly membershipsService: MembershipsService,
    @Inject(forwardRef(() => OrganizationsService))
    private readonly organizationsService: OrganizationsService,
    @Inject(forwardRef(() => SubgroupsService))
    private readonly subgroupsService: SubgroupsService,
    private readonly usersService: UsersService,
    private readonly eventEmitter: EventEmitter2,
    private readonly dataSource: DataSource,
  ) {}

  async ensureGroupRoom(organizationId: string): Promise<void> {
    await this.chatRepository.ensureGroupRooms([organizationId]);
  }

  async ensureSubgroupRoom(
    organizationId: string,
    subgroupId: string,
  ): Promise<void> {
    await this.chatRepository.ensureSubgroupRooms([{ organizationId, subgroupId }]);
  }

  async deleteSubgroupRoom(subgroupId: string): Promise<void> {
    await this.chatRepository.deleteSubgroupRoom(subgroupId);
  }

  async findRoomIdsForOrganization(organizationId: string): Promise<string[]> {
    const rooms = await this.chatRepository.findRoomsByOrgId(organizationId);
    return rooms.map((r) => r.id);
  }

  async findSubgroupRoomIdsForSubgroups(subgroupIds: string[]): Promise<string[]> {
    const rooms = await this.chatRepository.findSubgroupRoomsBySubgroupIds(subgroupIds);
    return rooms.map((r) => r.id);
  }

  async findSubgroupRoomsForOrg(
    organizationId: string,
  ): Promise<{ id: string; subgroupId: string }[]> {
    const rooms = await this.chatRepository.findRoomsByOrgId(organizationId);
    return rooms
      .filter((r) => r.type === ChatRoomType.SUBGROUP && Boolean(r.subgroupId))
      .map((r) => ({ id: r.id, subgroupId: r.subgroupId! }));
  }

  async assertUserCanAccessRoom(
    userId: string,
    roomId: string,
  ): Promise<ChatRoom> {
    const room = await this.chatRepository.findRoomById(roomId);
    if (!room) {
      throw new AppError(
        ErrorCodes.CHAT_ROOM_NOT_FOUND,
        'Chat room not found',
        404,
      );
    }

    const membership = await this.membershipsService.getMembership(
      userId,
      room.organizationId,
    );
    if (!membership) {
      throw new AppError(
        ErrorCodes.CHAT_ACCESS_DENIED,
        'You do not have access to this chat room',
        403,
      );
    }

    if (room.type === ChatRoomType.SUBGROUP) {
      if (!room.subgroupId) {
        throw new AppError(
          ErrorCodes.CHAT_ACCESS_DENIED,
          'You do not have access to this subgroup chat',
          403,
        );
      }
      const inSubgroup = await this.subgroupsService.isUserInSubgroup(
        userId,
        room.organizationId,
        room.subgroupId,
      );
      if (!inSubgroup) {
        throw new AppError(
          ErrorCodes.CHAT_ACCESS_DENIED,
          'You are not a member of this subgroup',
          403,
        );
      }
    }

    return room;
  }

  async listAccessibleRooms(userId: string): Promise<ChatRoomSummaryResponse[]> {
    const [memberships, subgroups] = await Promise.all([
      this.membershipsService.listUserMemberships(userId),
      this.subgroupsService.findUserSubgroupsAcrossOrgs(userId),
    ]);

    const orgIds = memberships.map((m) => m.organizationId);
    const subgroupIds = subgroups.map((s) => s.id);

    await Promise.all([
      this.chatRepository.ensureGroupRooms(orgIds),
      this.chatRepository.ensureSubgroupRooms(
        subgroups.map((s) => ({
          organizationId: s.organizationId,
          subgroupId: s.id,
        })),
      ),
    ]);

    const [groupRooms, subgroupRooms, orgCounts, subgroupCounts] =
      await Promise.all([
        this.chatRepository.findGroupRoomsByOrgIds(orgIds),
        this.chatRepository.findSubgroupRoomsBySubgroupIds(subgroupIds),
        this.membershipsService.countByOrganizationIds(orgIds),
        this.subgroupsService.countMembersBySubgroupIds(subgroupIds),
      ]);

    const allRooms = [...groupRooms, ...subgroupRooms];
    if (allRooms.length === 0) return [];

    const roomIds = allRooms.map((r) => r.id);
    const [lastMessageMap, unreadMap] = await Promise.all([
      this.chatRepository.findLastMessagesByRoomIds(roomIds),
      this.chatRepository.findUnreadCountsByRoomIds(userId, roomIds),
    ]);

    const orgById = new Map(
      memberships
        .filter((m) => Boolean(m.organization))
        .map((m) => [m.organizationId, m.organization]),
    );
    const subgroupById = new Map(subgroups.map((s) => [s.id, s]));

    const summaries: ChatRoomSummaryResponse[] = allRooms.map((room) => {
      const org = orgById.get(room.organizationId);
      const subgroup = room.subgroupId ? subgroupById.get(room.subgroupId) : undefined;
      const last = lastMessageMap.get(room.id);

      const organizationName =
        org?.name || subgroup?.organizationName || 'Organization';
      const name =
        room.type === ChatRoomType.GROUP
          ? organizationName
          : subgroup?.name || 'Subgroup';

      const memberCount =
        room.type === ChatRoomType.GROUP
          ? orgCounts.get(room.organizationId) ?? 1
          : subgroupCounts.get(room.subgroupId!) ?? 0;

      const lastMessageAt = last
        ? new Date(last.createdAt).toISOString()
        : room.lastMessageAt
          ? room.lastMessageAt.toISOString()
          : null;

      return {
        id: room.id,
        type: room.type,
        organizationId: room.organizationId,
        organizationName,
        subgroupId: room.subgroupId,
        name,
        memberCount,
        unreadCount: unreadMap.get(room.id) ?? 0,
        lastMessage: last
          ? {
              id: last.id,
              content: last.content,
              senderId: last.senderId,
              senderName: `${last.senderFirstName} ${last.senderLastName}`.trim(),
              createdAt: new Date(last.createdAt).toISOString(),
            }
          : null,
        lastMessageAt,
        createdAt: room.createdAt.toISOString(),
      };
    });

    summaries.sort((a, b) => {
      const timeA = new Date(a.lastMessageAt ?? a.createdAt).getTime();
      const timeB = new Date(b.lastMessageAt ?? b.createdAt).getTime();
      if (timeB !== timeA) return timeB - timeA;
      return a.name.localeCompare(b.name);
    });

    return summaries;
  }

  async getTotalUnreadCount(userId: string): Promise<{ count: number }> {
    const rooms = await this.listAccessibleRooms(userId);
    const count = rooms.reduce((sum, r) => sum + r.unreadCount, 0);
    return { count };
  }

  async getRoomDetail(
    userId: string,
    roomId: string,
  ): Promise<ChatRoomSummaryResponse> {
    const room = await this.assertUserCanAccessRoom(userId, roomId);
    const [org, subgroup, memberCount, lastMap, unreadMap] = await Promise.all([
      this.organizationsService.findById(room.organizationId),
      room.subgroupId
        ? this.subgroupsService.findByIdAndOrg(room.subgroupId, room.organizationId)
        : Promise.resolve(null),
      room.type === ChatRoomType.GROUP
        ? this.membershipsService.countOrgMembers(room.organizationId)
        : this.subgroupsService
            .countMembersBySubgroupIds([room.subgroupId!])
            .then((m) => m.get(room.subgroupId!) ?? 0),
      this.chatRepository.findLastMessagesByRoomIds([room.id]),
      this.chatRepository.findUnreadCountsByRoomIds(userId, [room.id]),
    ]);

    const last = lastMap.get(room.id);
    const organizationName = org?.name || 'Organization';
    const name =
      room.type === ChatRoomType.GROUP
        ? organizationName
        : subgroup?.name || 'Subgroup';

    return {
      id: room.id,
      type: room.type,
      organizationId: room.organizationId,
      organizationName,
      subgroupId: room.subgroupId,
      name,
      memberCount,
      unreadCount: unreadMap.get(room.id) ?? 0,
      lastMessage: last
        ? {
            id: last.id,
            content: last.content,
            senderId: last.senderId,
            senderName: `${last.senderFirstName} ${last.senderLastName}`.trim(),
            createdAt: new Date(last.createdAt).toISOString(),
          }
        : null,
      lastMessageAt: last
        ? new Date(last.createdAt).toISOString()
        : room.lastMessageAt
          ? room.lastMessageAt.toISOString()
          : null,
      createdAt: room.createdAt.toISOString(),
    };
  }

  async listMessages(
    userId: string,
    roomId: string,
    query: ListChatMessagesDto,
  ) {
    await this.assertUserCanAccessRoom(userId, roomId);
    const limit = query.limit ?? 50;

    let cursor: { createdAt: Date; id: string } | undefined;
    if (query.beforeId) {
      const anchor = await this.chatRepository.findMessageInRoom(
        query.beforeId,
        roomId,
      );
      if (anchor) {
        cursor = { createdAt: anchor.createdAt, id: anchor.id };
      }
    }

    const { items, hasMore } = await this.chatRepository.listMessages(
      roomId,
      limit,
      cursor,
    );

    const messages: ChatMessageResponse[] = items.map((row) => ({
      id: row.id,
      chatRoomId: row.chatRoomId,
      organizationId: row.organizationId,
      senderId: row.senderId,
      sender: {
        id: row.senderId,
        firstName: row.senderFirstName,
        lastName: row.senderLastName,
      },
      content: row.content,
      clientMessageId: row.clientMessageId,
      createdAt: new Date(row.createdAt).toISOString(),
      updatedAt: new Date(row.updatedAt).toISOString(),
    }));

    return {
      messages,
      hasMore,
      nextCursor: hasMore && messages.length > 0 ? messages[0].id : null,
    };
  }

  async sendMessage(
    userId: string,
    roomId: string,
    dto: SendChatMessageDto,
  ): Promise<ChatMessageResponse> {
    const room = await this.assertUserCanAccessRoom(userId, roomId);
    const content = dto.content.trim();
    if (!content) {
      throw new AppError(
        ErrorCodes.VALIDATION_ERROR,
        'Message content cannot be empty',
        400,
      );
    }

    const clientMessageId = dto.clientMessageId?.trim() || null;

    const { saved, wasDuplicate } = await this.dataSource.transaction(
      async (manager) => {
        if (clientMessageId) {
          const existing = await this.chatRepository.findByClientMessageId(
            manager,
            room.id,
            userId,
            clientMessageId,
          );
          if (existing) {
            return { saved: existing, wasDuplicate: true };
          }
        }

        let created: ChatMessage;
        try {
          const msg = manager.create(ChatMessage, {
            chatRoomId: room.id,
            organizationId: room.organizationId,
            senderId: userId,
            content,
            clientMessageId,
          });
          created = await manager.save(ChatMessage, msg);
        } catch (err: any) {
          // Handle concurrent duplicate submit with same clientMessageId
          if (clientMessageId && err?.code === '23505') {
            const existing = await this.chatRepository.findByClientMessageId(
              manager,
              room.id,
              userId,
              clientMessageId,
            );
            if (existing) {
              return { saved: existing, wasDuplicate: true };
            }
          }
          throw err;
        }

        await manager
          .createQueryBuilder()
          .update(ChatRoom)
          .set({ lastMessageAt: created.createdAt })
          .where('id = :id', { id: room.id })
          .execute();

        await this.chatRepository.upsertReadState(
          room.id,
          userId,
          created.id,
          created.createdAt,
          manager,
        );

        return { saved: created, wasDuplicate: false };
      },
    );

    const senderUser = await this.usersService.findById(userId);
    const message: ChatMessageResponse = {
      id: saved.id,
      chatRoomId: saved.chatRoomId,
      organizationId: saved.organizationId,
      senderId: saved.senderId,
      sender: {
        id: userId,
        firstName: senderUser?.firstName || 'Unknown',
        lastName: senderUser?.lastName || 'User',
      },
      content: saved.content,
      clientMessageId: saved.clientMessageId,
      createdAt: saved.createdAt.toISOString(),
      updatedAt: saved.updatedAt.toISOString(),
    };

    if (!wasDuplicate) {
      const recipientUserIds =
        room.type === ChatRoomType.GROUP
          ? await this.membershipsService.findUserIdsByOrg(room.organizationId)
          : await this.subgroupsService.findMemberUserIdsBySubgroup(
              room.organizationId,
              room.subgroupId!,
            );

      this.eventEmitter.emit(EventType.CHAT_MESSAGE_CREATED, {
        type: EventType.CHAT_MESSAGE_CREATED,
        payload: {
          entityId: message.id,
          roomId: room.id,
          roomType: room.type,
          subgroupId: room.subgroupId,
          message,
          recipientUserIds,
        },
        occurredAt: new Date(),
        organizationId: room.organizationId,
        triggeredBy: userId,
      } satisfies DomainEvent);
    }

    return message;
  }

  async markRoomRead(
    userId: string,
    roomId: string,
    lastReadMessageId?: string,
  ): Promise<{ roomId: string; lastReadMessageId: string | null }> {
    const room = await this.assertUserCanAccessRoom(userId, roomId);

    let targetMessage: ChatMessage | null = null;
    if (lastReadMessageId) {
      targetMessage = await this.chatRepository.findMessageInRoom(
        lastReadMessageId,
        room.id,
      );
      if (!targetMessage) {
        throw new AppError(
          ErrorCodes.VALIDATION_ERROR,
          'Specified message does not belong to this chat room',
          400,
        );
      }
    } else {
      targetMessage = await this.chatRepository.findLatestMessageInRoom(room.id);
    }

    const readAt = targetMessage?.createdAt ?? new Date();
    const resolvedMessageId = targetMessage?.id ?? null;

    await this.chatRepository.upsertReadState(
      room.id,
      userId,
      resolvedMessageId,
      readAt,
    );

    this.eventEmitter.emit(EventType.CHAT_ROOM_READ, {
      type: EventType.CHAT_ROOM_READ,
      payload: {
        entityId: room.id,
        roomId: room.id,
        lastReadMessageId: resolvedMessageId,
      },
      occurredAt: new Date(),
      organizationId: room.organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return { roomId: room.id, lastReadMessageId: resolvedMessageId };
  }
}
