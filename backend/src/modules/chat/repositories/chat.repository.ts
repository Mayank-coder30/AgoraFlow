import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { DataSource, EntityManager, In, IsNull, Repository } from 'typeorm';
import { ChatRoom, ChatRoomType } from '../entities/chat-room.entity';
import { ChatMessage } from '../entities/chat-message.entity';
import { ChatReadState } from '../entities/chat-read-state.entity';

export interface LastChatMessageRow {
  id: string;
  chatRoomId: string;
  senderId: string;
  senderFirstName: string;
  senderLastName: string;
  content: string;
  createdAt: Date | string;
}

export interface ChatMessageWithSenderRow {
  id: string;
  chatRoomId: string;
  organizationId: string;
  senderId: string;
  senderFirstName: string;
  senderLastName: string;
  content: string;
  clientMessageId: string | null;
  createdAt: Date | string;
  updatedAt: Date | string;
}

@Injectable()
export class ChatRepository {
  constructor(
    @InjectRepository(ChatRoom)
    private readonly roomRepo: Repository<ChatRoom>,
    @InjectRepository(ChatMessage)
    private readonly messageRepo: Repository<ChatMessage>,
    @InjectRepository(ChatReadState)
    private readonly readStateRepo: Repository<ChatReadState>,
    private readonly dataSource: DataSource,
  ) {}

  async ensureGroupRooms(organizationIds: string[]): Promise<void> {
    if (organizationIds.length === 0) return;
    await this.roomRepo
      .createQueryBuilder()
      .insert()
      .into(ChatRoom)
      .values(
        organizationIds.map((organizationId) => ({
          organizationId,
          type: ChatRoomType.GROUP,
          subgroupId: null,
        })),
      )
      .orIgnore()
      .execute();
  }

  async ensureSubgroupRooms(
    subgroups: { organizationId: string; subgroupId: string }[],
  ): Promise<void> {
    if (subgroups.length === 0) return;
    await this.roomRepo
      .createQueryBuilder()
      .insert()
      .into(ChatRoom)
      .values(
        subgroups.map((s) => ({
          organizationId: s.organizationId,
          type: ChatRoomType.SUBGROUP,
          subgroupId: s.subgroupId,
        })),
      )
      .orIgnore()
      .execute();
  }

  async findRoomById(id: string): Promise<ChatRoom | null> {
    return this.roomRepo.findOne({ where: { id } });
  }

  async findGroupRoomsByOrgIds(organizationIds: string[]): Promise<ChatRoom[]> {
    if (organizationIds.length === 0) return [];
    return this.roomRepo.find({
      where: {
        organizationId: In(organizationIds),
        type: ChatRoomType.GROUP,
        subgroupId: IsNull(),
      },
    });
  }

  async findSubgroupRoomsBySubgroupIds(
    subgroupIds: string[],
  ): Promise<ChatRoom[]> {
    if (subgroupIds.length === 0) return [];
    return this.roomRepo.find({
      where: {
        subgroupId: In(subgroupIds),
        type: ChatRoomType.SUBGROUP,
      },
    });
  }

  async findRoomsByOrgId(organizationId: string): Promise<ChatRoom[]> {
    return this.roomRepo.find({ where: { organizationId } });
  }

  async findLastMessagesByRoomIds(
    roomIds: string[],
  ): Promise<Map<string, LastChatMessageRow>> {
    const map = new Map<string, LastChatMessageRow>();
    if (roomIds.length === 0) return map;

    const rows: LastChatMessageRow[] = await this.dataSource.query(
      `
      SELECT DISTINCT ON (m.chat_room_id)
        m.id,
        m.chat_room_id AS "chatRoomId",
        m.sender_id AS "senderId",
        u.first_name AS "senderFirstName",
        u.last_name AS "senderLastName",
        m.content,
        m.created_at AS "createdAt"
      FROM chat_messages m
      INNER JOIN users u ON u.id = m.sender_id
      WHERE m.chat_room_id = ANY($1::uuid[])
      ORDER BY m.chat_room_id, m.created_at DESC, m.id DESC
      `,
      [roomIds],
    );

    for (const row of rows) {
      map.set(row.chatRoomId, row);
    }
    return map;
  }

  async findUnreadCountsByRoomIds(
    userId: string,
    roomIds: string[],
  ): Promise<Map<string, number>> {
    const map = new Map<string, number>();
    if (roomIds.length === 0) return map;

    const rows: { roomId: string; count: string | number }[] =
      await this.dataSource.query(
        `
        SELECT m.chat_room_id AS "roomId", COUNT(*)::int AS "count"
        FROM chat_messages m
        LEFT JOIN chat_read_states rs
          ON rs.chat_room_id = m.chat_room_id AND rs.user_id = $1
        LEFT JOIN chat_messages lrm
          ON lrm.id = rs.last_read_message_id
        WHERE m.chat_room_id = ANY($2::uuid[])
          AND m.sender_id <> $1
          AND (
            rs.id IS NULL
            OR (lrm.id IS NOT NULL AND (m.created_at, m.id) > (lrm.created_at, lrm.id))
            OR (lrm.id IS NULL AND m.created_at > rs.last_read_at)
          )
        GROUP BY m.chat_room_id
        `,
        [userId, roomIds],
      );

    for (const row of rows) {
      map.set(row.roomId, Number(row.count));
    }
    return map;
  }

  async findMessageInRoom(
    messageId: string,
    chatRoomId: string,
  ): Promise<ChatMessage | null> {
    return this.messageRepo.findOne({
      where: { id: messageId, chatRoomId },
    });
  }

  async findLatestMessageInRoom(
    chatRoomId: string,
  ): Promise<ChatMessage | null> {
    return this.messageRepo.findOne({
      where: { chatRoomId },
      order: { createdAt: 'DESC', id: 'DESC' },
    });
  }

  async listMessages(
    chatRoomId: string,
    limit: number,
    cursor?: { createdAt: Date; id: string },
  ): Promise<{ items: ChatMessageWithSenderRow[]; hasMore: boolean }> {
    const take = limit + 1;
    const params: unknown[] = [chatRoomId];
    let cursorClause = '';
    if (cursor) {
      params.push(cursor.createdAt, cursor.id);
      cursorClause = 'AND (m.created_at, m.id) < ($2::timestamptz, $3::uuid)';
    }
    params.push(take);
    const limitParam = `$${params.length}`;

    const rows: ChatMessageWithSenderRow[] = await this.dataSource.query(
      `
      SELECT
        m.id,
        m.chat_room_id AS "chatRoomId",
        m.organization_id AS "organizationId",
        m.sender_id AS "senderId",
        u.first_name AS "senderFirstName",
        u.last_name AS "senderLastName",
        m.content,
        m.client_message_id AS "clientMessageId",
        m.created_at AS "createdAt",
        m.updated_at AS "updatedAt"
      FROM chat_messages m
      INNER JOIN users u ON u.id = m.sender_id
      WHERE m.chat_room_id = $1
        ${cursorClause}
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT ${limitParam}
      `,
      params,
    );

    const hasMore = rows.length > limit;
    const sliced = hasMore ? rows.slice(0, limit) : rows;
    sliced.reverse();
    return { items: sliced, hasMore };
  }

  async findByClientMessageId(
    manager: EntityManager,
    chatRoomId: string,
    senderId: string,
    clientMessageId: string,
  ): Promise<ChatMessage | null> {
    return manager.findOne(ChatMessage, {
      where: { chatRoomId, senderId, clientMessageId },
    });
  }

  async upsertReadState(
    chatRoomId: string,
    userId: string,
    lastReadMessageId: string | null,
    lastReadAt: Date,
    manager?: EntityManager,
  ): Promise<void> {
    const executor = manager ?? this.dataSource;
    await executor.query(
      `
      INSERT INTO "chat_read_states" ("chat_room_id", "user_id", "last_read_message_id", "last_read_at", "updated_at")
      VALUES ($1, $2, $3, $4, now())
      ON CONFLICT ("chat_room_id", "user_id")
      DO UPDATE SET
        "last_read_message_id" = COALESCE(EXCLUDED."last_read_message_id", "chat_read_states"."last_read_message_id"),
        "last_read_at" = GREATEST("chat_read_states"."last_read_at", EXCLUDED."last_read_at"),
        "updated_at" = now()
      `,
      [chatRoomId, userId, lastReadMessageId, lastReadAt],
    );
  }

  async deleteSubgroupRoom(subgroupId: string): Promise<void> {
    await this.roomRepo.delete({ subgroupId, type: ChatRoomType.SUBGROUP });
  }
}
