import { Inject, Injectable, Logger, Optional, forwardRef } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { randomUUID } from 'crypto';
import { DomainEvent } from '../../../shared/interfaces/domain-event.interface';
import { EventType, ProposalStage } from '../../../shared/enums';
import { SubgroupsService } from '../../organizations/services/subgroups.service';
import { ChatService } from '../../chat/services/chat.service';
import { RealtimeService } from '../services/realtime.service';
import { RealtimeEvent } from '../types/realtime-event.interface';
import { isRealtimeEvent } from '../types/realtime-events';

@Injectable()
export class RealtimeListener {
  private readonly logger = new Logger(RealtimeListener.name);

  constructor(
    private readonly realtimeService: RealtimeService,
    @Inject(forwardRef(() => SubgroupsService))
    private readonly subgroupsService: SubgroupsService,
    @Optional()
    @Inject(forwardRef(() => ChatService))
    private readonly chatService?: ChatService,
  ) {}

  @OnEvent('task.*')
  handleTaskEvent(event: DomainEvent) {
    this.forwardIfAllowed(event);
  }

  @OnEvent('project.*')
  handleProjectEvent(event: DomainEvent) {
    this.forwardIfAllowed(event);
  }

  @OnEvent('milestone.*')
  handleMilestoneEvent(event: DomainEvent) {
    this.forwardIfAllowed(event);
  }

  @OnEvent('member.*')
  async handleMemberEvent(event: DomainEvent) {
    this.forwardIfAllowed(event);

    const targetUserId = event.payload?.userId as string | undefined;
    if (!targetUserId || !event.organizationId) return;

    if (event.type === EventType.MEMBER_REMOVED) {
      const roomIds = this.chatService
        ? await this.chatService.findRoomIdsForOrganization(event.organizationId)
        : [];
      this.realtimeService.evictUserFromRooms(targetUserId, [
        `org:${event.organizationId}`,
        ...roomIds.map((id) => `chat:${id}`),
      ]);
      this.realtimeService.broadcastToUser(
        targetUserId,
        EventType.CHAT_ACCESS_REVOKED,
        {
          ...this.toRealtimeEvent(event),
          type: EventType.CHAT_ACCESS_REVOKED,
          data: {
            organizationId: event.organizationId,
            roomIds,
          },
        },
      );
      return;
    }

    if (event.type === EventType.MEMBER_SUBGROUPS_UPDATED && this.chatService) {
      const activeSubgroups = new Set<string>(
        Array.isArray(event.payload?.subgroupIds)
          ? (event.payload.subgroupIds as string[])
          : [],
      );
      const subgroupRooms = await this.chatService.findSubgroupRoomsForOrg(
        event.organizationId,
      );
      const revokedRoomIds = subgroupRooms
        .filter((r) => !activeSubgroups.has(r.subgroupId))
        .map((r) => r.id);

      if (revokedRoomIds.length > 0) {
        this.realtimeService.evictUserFromRooms(
          targetUserId,
          revokedRoomIds.map((id) => `chat:${id}`),
        );
        this.realtimeService.broadcastToUser(
          targetUserId,
          EventType.CHAT_ACCESS_REVOKED,
          {
            ...this.toRealtimeEvent(event),
            type: EventType.CHAT_ACCESS_REVOKED,
            data: {
              organizationId: event.organizationId,
              roomIds: revokedRoomIds,
            },
          },
        );
      }

      this.realtimeService.broadcastToUser(
        targetUserId,
        EventType.CHAT_ROOMS_UPDATED,
        {
          ...this.toRealtimeEvent(event),
          type: EventType.CHAT_ROOMS_UPDATED,
        },
      );
      return;
    }

    if (event.type === EventType.MEMBER_JOINED) {
      this.realtimeService.broadcastToUser(
        targetUserId,
        EventType.CHAT_ROOMS_UPDATED,
        {
          ...this.toRealtimeEvent(event),
          type: EventType.CHAT_ROOMS_UPDATED,
        },
      );
    }
  }

  @OnEvent('subgroup.*')
  handleSubgroupEvent(event: DomainEvent) {
    this.forwardIfAllowed(event);
  }

  @OnEvent('organization.*')
  handleOrganizationEvent(event: DomainEvent) {
    this.forwardIfAllowed(event);
  }

  @OnEvent('proposal.*')
  async handleProposalEvent(event: DomainEvent) {
    if (!isRealtimeEvent(event.type) || !event.organizationId) return;
    if (event.payload?.stage === ProposalStage.DRAFT) return;

    const realtimeEvent = this.toRealtimeEvent(event);
    const proposalId = event.payload?.entityId;
    if (proposalId) {
      this.realtimeService.broadcastToProposal(
        proposalId,
        event.type,
        realtimeEvent,
      );
    }

    const subgroupId = event.payload?.subgroupId as string | null | undefined;
    if (subgroupId) {
      try {
        const eligibleUserIds =
          await this.subgroupsService.findMemberUserIdsBySubgroup(
            event.organizationId,
            subgroupId,
          );
        eligibleUserIds.forEach((uid) => {
          this.realtimeService.broadcastToUser(uid, event.type, realtimeEvent);
        });
      } catch (err: any) {
        this.logger.error(
          `Failed to broadcast subgroup proposal event: ${err?.message}`,
        );
      }
      return;
    }

    this.realtimeService.broadcastToOrg(
      event.organizationId,
      event.type,
      realtimeEvent,
    );
  }

  @OnEvent('comment.*')
  handleCommentEvent(event: DomainEvent) {
    if (!isRealtimeEvent(event.type) || !event.organizationId) return;
    const proposalId = event.payload?.proposalId;
    if (!proposalId) return;

    const realtimeEvent = this.toRealtimeEvent(event);
    this.realtimeService.broadcastToProposal(
      proposalId,
      event.type,
      realtimeEvent,
    );
  }

  @OnEvent('vote.*')
  async handleVoteEvent(event: DomainEvent) {
    if (!isRealtimeEvent(event.type) || !event.organizationId) return;
    const proposalId = event.payload?.proposalId;
    if (!proposalId) return;

    const realtimeEvent = this.toRealtimeEvent(event);
    this.realtimeService.broadcastToProposal(
      proposalId,
      event.type,
      realtimeEvent,
    );

    // Also notify authorized org/subgroup listeners (without voter actorId)
    // so /polls and /analytics refresh live vote counts cleanly.
    const orgTallyEvent: RealtimeEvent = {
      ...realtimeEvent,
      actorId: '',
    };
    const subgroupId = event.payload?.subgroupId as string | null | undefined;
    if (subgroupId) {
      try {
        const eligibleUserIds =
          await this.subgroupsService.findMemberUserIdsBySubgroup(
            event.organizationId,
            subgroupId,
          );
        eligibleUserIds.forEach((uid) => {
          this.realtimeService.broadcastToUser(uid, event.type, orgTallyEvent);
        });
      } catch (err: any) {
        this.logger.error(
          `Failed to broadcast subgroup vote event: ${err?.message}`,
        );
      }
      return;
    }

    this.realtimeService.broadcastToOrg(
      event.organizationId,
      event.type,
      orgTallyEvent,
    );
  }

  @OnEvent('analytics.*')
  handleAnalyticsEvent(event: DomainEvent) {
    this.forwardIfAllowed(event);
  }

  @OnEvent('attachment.*')
  handleAttachmentEvent(event: DomainEvent) {
    this.forwardIfAllowed(event);
  }

  @OnEvent('invoice.*')
  handleInvoiceEvent(event: DomainEvent) {
    this.forwardIfAllowed(event);
  }

  @OnEvent('ai.*')
  handleAiEvent(event: DomainEvent) {
    if (!isRealtimeEvent(event.type) || !event.organizationId) return;
    const proposalId = event.payload?.proposalId ?? event.payload?.entityId;
    if (!proposalId) return;

    const realtimeEvent = this.toRealtimeEvent(event);
    this.realtimeService.broadcastToProposal(
      proposalId,
      event.type,
      realtimeEvent,
    );
  }

  @OnEvent(EventType.CHAT_MESSAGE_CREATED)
  handleChatMessageCreated(event: DomainEvent) {
    if (!event.organizationId) return;
    const roomId = event.payload?.roomId as string | undefined;
    if (!roomId) return;

    const realtimeEvent = this.toRealtimeEvent(event);
    this.realtimeService.broadcastToChatRoom(
      roomId,
      EventType.CHAT_MESSAGE_CREATED,
      realtimeEvent,
    );

    const recipients = Array.isArray(event.payload?.recipientUserIds)
      ? (event.payload.recipientUserIds as string[])
      : [];
    const previewEvent: RealtimeEvent = {
      ...realtimeEvent,
      type: EventType.CHAT_ROOMS_UPDATED,
    };
    for (const uid of recipients) {
      this.realtimeService.broadcastToUser(
        uid,
        EventType.CHAT_ROOMS_UPDATED,
        previewEvent,
      );
    }
  }

  @OnEvent(EventType.CHAT_ROOM_READ)
  handleChatRoomRead(event: DomainEvent) {
    if (!event.organizationId || !event.triggeredBy) return;
    this.realtimeService.broadcastToUser(
      event.triggeredBy,
      EventType.CHAT_ROOM_READ,
      this.toRealtimeEvent(event),
    );
  }

  private forwardIfAllowed(event: DomainEvent): void {
    if (!isRealtimeEvent(event.type)) return;
    if (!event.organizationId) return;

    const realtimeEvent = this.toRealtimeEvent(event);
    this.realtimeService.broadcastToOrg(
      event.organizationId,
      event.type,
      realtimeEvent,
    );
  }

  private toRealtimeEvent(event: DomainEvent): RealtimeEvent {
    return {
      eventId: event.eventId ?? randomUUID(),
      type: event.type,
      version: 1,
      entity: event.type.split('.')[0],
      entityId: event.payload?.entityId ?? '',
      data: event.payload,
      actorId: event.triggeredBy,
      timestamp: event.occurredAt.toISOString(),
      organizationId: event.organizationId,
    };
  }
}
