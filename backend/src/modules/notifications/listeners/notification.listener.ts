import { Inject, Injectable, Logger, Optional, forwardRef } from '@nestjs/common';
import { OnEvent } from '@nestjs/event-emitter';
import { NotificationsService } from '../services/notifications.service';
import { MembershipsService } from '../../organizations/services/memberships.service';
import { SubgroupsService } from '../../organizations/services/subgroups.service';
import { IQueueService, QUEUE_SERVICE } from '../../../infrastructure/queue';
import { DomainEvent } from '../../../shared/interfaces/domain-event.interface';
import { EventType, ProposalStage } from '../../../shared/enums';

@Injectable()
export class NotificationListener {
  private readonly logger = new Logger(NotificationListener.name);

  constructor(
    private readonly notificationsService: NotificationsService,
    @Inject(forwardRef(() => MembershipsService))
    private readonly membershipsService: MembershipsService,
    @Inject(forwardRef(() => SubgroupsService))
    private readonly subgroupsService: SubgroupsService,
    @Optional()
    @Inject(QUEUE_SERVICE)
    private readonly queueService?: IQueueService,
  ) {}

  @OnEvent(EventType.TASK_CREATED)
  async handleTaskCreated(event: DomainEvent): Promise<void> {
    const assignedTo = event.payload?.snapshot?.assignedTo || event.payload?.changes?.assignedTo;
    if (!assignedTo || assignedTo === event.triggeredBy) return;

    try {
      await this.notificationsService.create({
        userId: assignedTo,
        organizationId: event.organizationId,
        type: 'task_assigned',
        title: 'New task assigned to you',
        message: `You've been assigned "${event.payload?.snapshot?.title || 'a task'}"`,
        entityType: 'task',
        entityId: event.payload?.entityId,
        actorId: event.triggeredBy,
      });
    } catch (err: any) {
      this.logger.error(`Failed to create task notification: ${err?.message}`);
    }
  }

  @OnEvent(EventType.TASK_UPDATED)
  async handleTaskUpdated(event: DomainEvent): Promise<void> {
    const newAssignee = event.payload?.changes?.assignedTo;
    if (!newAssignee || newAssignee === event.triggeredBy) return;

    try {
      await this.notificationsService.create({
        userId: newAssignee,
        organizationId: event.organizationId,
        type: 'task_assigned',
        title: 'Task assigned to you',
        message: `You've been assigned "${event.payload?.snapshot?.title || 'a task'}"`,
        entityType: 'task',
        entityId: event.payload?.entityId,
        actorId: event.triggeredBy,
      });
    } catch (err: any) {
      this.logger.error(`Failed to create reassignment notification: ${err?.message}`);
    }
  }

  @OnEvent(EventType.INVITE_CREATED)
  async handleInviteCreated(event: DomainEvent): Promise<void> {
    // Only notify if the invited user already exists in the system
    // We can't notify by userId since we only have email at invite time
    // This is handled separately - the invite email is the notification
    this.logger.debug(`Invite created event received for org ${event.organizationId}`);
  }

  @OnEvent(EventType.MEMBER_JOINED)
  async handleMemberJoined(event: DomainEvent): Promise<void> {
    const userId = event.payload?.userId;
    if (!userId) return;

    try {
      await this.notificationsService.create({
        userId,
        organizationId: event.organizationId,
        type: 'member_joined',
        title: 'Welcome to the team!',
        message: `You've joined the organization`,
        entityType: 'organization',
        entityId: event.organizationId,
        actorId: event.triggeredBy,
      });
    } catch (err: any) {
      this.logger.error(`Failed to create member joined notification: ${err?.message}`);
    }
  }

  @OnEvent(EventType.PROPOSAL_CREATED)
  async handleProposalCreated(event: DomainEvent): Promise<void> {
    if (event.payload?.stage === ProposalStage.DRAFT) return;
    await this.notifyProposalAudience(
      event,
      'proposal_created',
      'New proposal submitted',
      `"${event.payload?.title || 'A proposal'}" is open for review`,
    );
  }

  @OnEvent(EventType.PROPOSAL_STAGE_CHANGED)
  async handleProposalStageChanged(event: DomainEvent): Promise<void> {
    const { entityId, title, from, to, creatorId, reason } = event.payload ?? {};
    if (!entityId || !event.organizationId) return;

    if (from === ProposalStage.DRAFT && to === ProposalStage.SUBMITTED) {
      await this.notifyProposalAudience(
        event,
        'proposal_created',
        'New proposal submitted',
        `"${title || 'A proposal'}" was submitted`,
      );
      return;
    }

    if (to === ProposalStage.VOTING) {
      await this.notifyProposalAudience(
        event,
        'proposal_stage_changed',
        'Voting opened',
        `"${title || 'A proposal'}" is now open for voting`,
        {
          headline: 'Voting is now open',
          summaryLine: `Cast your vote before voting closes.`,
          ctaLabel: 'Review & Vote',
        },
      );
      return;
    }

    if (reason === 'voting_deadline_reached') {
      try {
        if (creatorId) {
          await this.notificationsService.create({
            userId: creatorId,
            organizationId: event.organizationId,
            type: 'proposal_stage_changed',
            title: 'Voting closed',
            message: `Voting on "${title || 'a proposal'}" reached its deadline and is ready for review`,
            entityType: 'proposal',
            entityId,
            actorId: creatorId,
          });
        }
      } catch (err: any) {
        this.logger.error(
          `Failed to notify creator on voting close: ${err?.message}`,
        );
      }
      return;
    }

    if (creatorId && creatorId !== event.triggeredBy) {
      try {
        await this.notificationsService.create({
          userId: creatorId,
          organizationId: event.organizationId,
          type: 'proposal_stage_changed',
          title: 'Proposal stage updated',
          message: `"${title || 'Your proposal'}" moved from ${from} to ${to}`,
          entityType: 'proposal',
          entityId,
          actorId: event.triggeredBy,
        });
      } catch (err: any) {
        this.logger.error(
          `Failed to create proposal stage notification: ${err?.message}`,
        );
      }
    }
  }

  @OnEvent(EventType.COMMENT_CREATED)
  async handleCommentCreated(event: DomainEvent): Promise<void> {
    const { proposalId, proposalTitle, creatorId } = event.payload ?? {};
    if (!proposalId || !creatorId || creatorId === event.triggeredBy) return;

    try {
      await this.notificationsService.create({
        userId: creatorId,
        organizationId: event.organizationId,
        type: 'proposal_comment',
        title: 'New comment on your proposal',
        message: `Someone commented on "${proposalTitle || 'your proposal'}"`,
        entityType: 'proposal',
        entityId: proposalId,
        actorId: event.triggeredBy,
      });
    } catch (err: any) {
      this.logger.error(
        `Failed to create proposal comment notification: ${err?.message}`,
      );
    }
  }

  @OnEvent(EventType.PROPOSAL_IMPLEMENTED)
  async handleProposalImplemented(event: DomainEvent): Promise<void> {
    const { entityId, title, projectId, projectName, creatorId } =
      event.payload ?? {};
    if (!entityId || !creatorId || creatorId === event.triggeredBy) return;

    try {
      await this.notificationsService.create({
        userId: creatorId,
        organizationId: event.organizationId,
        type: 'proposal_implemented',
        title: 'Proposal converted into a project',
        message: `"${title || 'Your proposal'}" is now active as project "${projectName || 'New Project'}"`,
        entityType: 'proposal',
        entityId,
        actorId: event.triggeredBy,
      });

      if (this.queueService) {
        await this.queueService
          .addJob('notification-proposal-email', {
            organizationId: event.organizationId,
            recipientUserIds: [creatorId],
            proposalId: entityId,
            proposalTitle: title || 'Approved Proposal',
            headline: 'Proposal converted into a project',
            summaryLine: `Project "${projectName || 'New Project'}" has been created from your approved proposal.`,
            ctaLabel: 'Open Project',
            projectId,
          })
          .catch((err: Error) =>
            this.logger.warn(`Failed to queue proposal implemented email: ${err.message}`),
          );
      }
    } catch (err: any) {
      this.logger.error(
        `Failed to create proposal implemented notification: ${err?.message}`,
      );
    }
  }

  private async notifyProposalAudience(
    event: DomainEvent,
    type: string,
    title: string,
    message: string,
    emailConfig?: {
      headline: string;
      summaryLine: string;
      ctaLabel: string;
    },
  ): Promise<void> {
    const proposalId = event.payload?.entityId;
    const subgroupId = event.payload?.subgroupId as string | null | undefined;
    if (!proposalId || !event.organizationId) return;

    try {
      // Confidentiality rule: subgroup-scoped proposals notify only subgroup members
      const recipientIds = subgroupId
        ? await this.subgroupsService.findMemberUserIdsBySubgroup(
            event.organizationId,
            subgroupId,
          )
        : (await this.membershipsService.listOrgMembers(event.organizationId)).map(
            (m) => m.userId,
          );

      const uniqueRecipients = [...new Set(recipientIds)].filter(
        (id) => id && id !== event.triggeredBy,
      );

      await Promise.all(
        uniqueRecipients.map((recipientId) =>
          this.notificationsService.create({
            userId: recipientId,
            organizationId: event.organizationId,
            type,
            title,
            message,
            entityType: 'proposal',
            entityId: proposalId,
            actorId: event.triggeredBy,
          }),
        ),
      );

      if (emailConfig && uniqueRecipients.length > 0 && this.queueService) {
        await this.queueService
          .addJob('notification-proposal-email', {
            organizationId: event.organizationId,
            recipientUserIds: uniqueRecipients,
            proposalId,
            proposalTitle: event.payload?.title || 'Proposal',
            headline: emailConfig.headline,
            summaryLine: emailConfig.summaryLine,
            ctaLabel: emailConfig.ctaLabel,
          })
          .catch((err: Error) =>
            this.logger.warn(`Failed to queue audience email: ${err.message}`),
          );
      }
    } catch (err: any) {
      this.logger.error(
        `Failed to fan out proposal notifications: ${err?.message}`,
      );
    }
  }
}
