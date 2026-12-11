import { Injectable, Logger } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { EventType } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

@Injectable()
export class MembershipListener {
  private readonly logger = new Logger(MembershipListener.name);

  @OnEvent(EventType.MEMBER_JOINED)
  handleMemberJoined(event: DomainEvent) {
    this.logger.log(
      `Member joined org ${event.organizationId}: ${event.payload.userId} (${event.payload.role})`,
    );
  }

  @OnEvent(EventType.MEMBER_INVITED)
  handleMemberInvited(event: DomainEvent) {
    this.logger.log(
      `Member invited to org ${event.organizationId}: ${event.payload.email}`,
    );
  }

  @OnEvent(EventType.ORGANIZATION_CREATED)
  handleOrgCreated(event: DomainEvent) {
    this.logger.log(
      `Organization created: ${event.organizationId} (${event.payload.slug})`,
    );
  }

  @OnEvent(EventType.ORGANIZATION_UPDATED)
  handleOrgUpdated(event: DomainEvent) {
    this.logger.log(`Organization settings updated: ${event.organizationId}`);
  }

  @OnEvent(EventType.MEMBER_ROLE_UPDATED)
  handleMemberRoleUpdated(event: DomainEvent) {
    this.logger.log(
      `Member role updated in org ${event.organizationId}: ${event.payload.userId} → ${event.payload.role}`,
    );
  }

  @OnEvent(EventType.MEMBER_REMOVED)
  handleMemberRemoved(event: DomainEvent) {
    this.logger.log(
      `Member removed from org ${event.organizationId}: ${event.payload.userId}`,
    );
  }

  @OnEvent(EventType.INVITE_CREATED)
  handleInviteCreated(event: DomainEvent) {
    this.logger.log(
      `Invite created for org ${event.organizationId} (role: ${event.payload.role})`,
    );
  }

  @OnEvent(EventType.INVITE_REVOKED)
  handleInviteRevoked(event: DomainEvent) {
    this.logger.log(
      `Invite revoked in org ${event.organizationId}: ${event.payload.entityId}`,
    );
  }
}
