import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { ChatService } from '../services/chat.service';
import { EventType } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

@Injectable()
export class ChatRoomsListener {
  private readonly logger = new Logger(ChatRoomsListener.name);

  constructor(private readonly chatService: ChatService) {}

  @OnEvent(EventType.ORGANIZATION_CREATED)
  async handleOrgCreated(event: DomainEvent): Promise<void> {
    if (!event.organizationId) return;
    try {
      await this.chatService.ensureGroupRoom(event.organizationId);
    } catch (err: any) {
      this.logger.error(
        `Failed to provision group chat room for org ${event.organizationId}: ${err?.message}`,
      );
    }
  }

  @OnEvent(EventType.SUBGROUP_CREATED)
  async handleSubgroupCreated(event: DomainEvent): Promise<void> {
    const subgroupId = event.payload?.entityId as string | undefined;
    if (!event.organizationId || !subgroupId) return;
    try {
      await this.chatService.ensureSubgroupRoom(event.organizationId, subgroupId);
    } catch (err: any) {
      this.logger.error(
        `Failed to provision subgroup chat room ${subgroupId}: ${err?.message}`,
      );
    }
  }

  @OnEvent(EventType.SUBGROUP_DELETED)
  async handleSubgroupDeleted(event: DomainEvent): Promise<void> {
    const subgroupId = event.payload?.entityId as string | undefined;
    if (!subgroupId) return;
    try {
      await this.chatService.deleteSubgroupRoom(subgroupId);
    } catch (err: any) {
      this.logger.error(
        `Failed to remove subgroup chat room ${subgroupId}: ${err?.message}`,
      );
    }
  }
}
