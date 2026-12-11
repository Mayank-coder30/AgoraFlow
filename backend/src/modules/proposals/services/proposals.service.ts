import { Inject, Injectable, Logger, Optional, forwardRef } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { DataSource, EntityManager } from 'typeorm';
import { ProposalsRepository } from '../repositories/proposals.repository';
import { GovernanceEventsRepository } from '../repositories/governance-events.repository';
import { ProposalAccessService } from './proposal-access.service';
import { SubgroupsService } from '../../organizations/services/subgroups.service';
import { OrganizationsService } from '../../organizations/services/organizations.service';
import { ProjectsService } from '../../projects/services/projects.service';
import { MilestonesService } from '../../projects/services/milestones.service';
import { TasksService } from '../../tasks/services/tasks.service';
import { AiOrchestratorService } from '../../ai/services/ai-orchestrator.service';
import { QUEUE_SERVICE, IQueueService } from '../../../infrastructure/queue';
import {
  ConvertProposalDto,
  CreateProposalDto,
  ListProposalsDto,
  TransitionProposalDto,
  UpdateProposalDto,
} from '../dto';
import { Proposal } from '../entities/proposal.entity';
import { GovernanceEvent } from '../entities/governance-event.entity';
import { PaginationDto } from '../../../shared/dto/pagination.dto';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import {
  EventType,
  GovernanceEventType,
  ProposalAiStatus,
  ProposalPriority,
  ProposalStage,
  Role,
} from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

@Injectable()
export class ProposalsService {
  private readonly logger = new Logger(ProposalsService.name);

  constructor(
    private readonly proposalsRepository: ProposalsRepository,
    private readonly governanceEventsRepository: GovernanceEventsRepository,
    private readonly accessService: ProposalAccessService,
    @Inject(forwardRef(() => SubgroupsService))
    private readonly subgroupsService: SubgroupsService,
    @Inject(forwardRef(() => OrganizationsService))
    private readonly organizationsService: OrganizationsService,
    private readonly eventEmitter: EventEmitter2,
    private readonly dataSource: DataSource,
    @Optional()
    @Inject(QUEUE_SERVICE)
    private readonly queueService?: IQueueService,
    @Optional()
    @Inject(forwardRef(() => ProjectsService))
    private readonly projectsService?: ProjectsService,
    @Optional()
    @Inject(forwardRef(() => MilestonesService))
    private readonly milestonesService?: MilestonesService,
    @Optional()
    @Inject(forwardRef(() => TasksService))
    private readonly tasksService?: TasksService,
    @Optional()
    @Inject(forwardRef(() => AiOrchestratorService))
    private readonly aiOrchestratorService?: AiOrchestratorService,
  ) {}

  async create(
    organizationId: string,
    userId: string,
    role: string,
    dto: CreateProposalDto,
  ) {
    if (dto.subgroupId) {
      await this.assertValidSubgroupForAuthor(
        organizationId,
        userId,
        role,
        dto.subgroupId,
      );
    }

    const stage = dto.stage ?? ProposalStage.SUBMITTED;
    const priorityLevel = dto.priorityLevel ?? ProposalPriority.MEDIUM;

    const createdId = await this.dataSource.transaction(async (manager) => {
      const proposal = await this.proposalsRepository.create(
        {
          organizationId,
          creatorId: userId,
          subgroupId: dto.subgroupId ?? null,
          title: dto.title.trim(),
          description: dto.description.trim(),
          problemStatement: dto.problemStatement?.trim() || null,
          expectedBenefits: dto.expectedBenefits?.trim() || null,
          priorityLevel,
          estimatedCost: dto.estimatedCost?.trim() || null,
          estimatedImpact: dto.estimatedImpact?.trim() || null,
          stage,
          aiStatus: ProposalAiStatus.PENDING,
        },
        manager,
      );

      await this.governanceEventsRepository.create(
        {
          organizationId,
          proposalId: proposal.id,
          actorId: userId,
          eventType: GovernanceEventType.PROPOSAL_CREATED,
          metadata: {
            stage,
            priorityLevel,
            subgroupId: proposal.subgroupId,
          },
        },
        manager,
      );

      return proposal.id;
    });

    const hydrated = await this.proposalsRepository.findByIdAndOrg(
      createdId,
      organizationId,
    );

    this.logger.log(
      `Proposal created: ${createdId} (${stage}) in org ${organizationId}`,
    );

    if (hydrated && hydrated.stage !== ProposalStage.DRAFT) {
      this.eventEmitter.emit(EventType.PROPOSAL_CREATED, {
        type: EventType.PROPOSAL_CREATED,
        payload: {
          entityId: hydrated.id,
          title: hydrated.title,
          stage: hydrated.stage,
          subgroupId: hydrated.subgroupId,
          priorityLevel: hydrated.priorityLevel,
        },
        occurredAt: new Date(),
        organizationId,
        triggeredBy: userId,
      } satisfies DomainEvent);
    }

    return hydrated;
  }

  async findAll(
    organizationId: string,
    userId: string,
    role: string,
    query: ListProposalsDto,
  ) {
    const memberSubgroupIds =
      role === Role.ADMIN
        ? []
        : await this.subgroupsService.getUserSubgroupIds(
            userId,
            organizationId,
          );

    const [data, total] = await this.proposalsRepository.findByOrg(
      organizationId,
      query,
      { userId, role, memberSubgroupIds },
    );

    return {
      data,
      meta: {
        page: query.page ?? 1,
        total,
      },
    };
  }

  async findAccessibleForUser(
    id: string,
    organizationId: string,
    userId: string,
    role: string,
  ): Promise<{ proposal: Proposal; memberSubgroupIds: string[] }> {
    const proposal = await this.proposalsRepository.findByIdAndOrg(
      id,
      organizationId,
    );
    if (!proposal) {
      throw new AppError(
        ErrorCodes.PROPOSAL_NOT_FOUND,
        'Proposal not found',
        404,
      );
    }

    const memberSubgroupIds =
      role !== Role.ADMIN || Boolean(proposal.subgroupId)
        ? await this.subgroupsService.getUserSubgroupIds(
            userId,
            organizationId,
          )
        : [];

    this.accessService.assertCanView(
      userId,
      role,
      memberSubgroupIds,
      proposal,
    );

    return { proposal, memberSubgroupIds };
  }

  async findOne(
    id: string,
    organizationId: string,
    userId: string,
    role: string,
  ) {
    let { proposal, memberSubgroupIds } = await this.findAccessibleForUser(
      id,
      organizationId,
      userId,
      role,
    );

    if (
      proposal.stage === ProposalStage.VOTING &&
      proposal.votingEndsAt &&
      new Date(proposal.votingEndsAt) <= new Date()
    ) {
      const closed = await this.closeExpiredVotingProposal(proposal.id);
      if (closed) {
        const refreshed = await this.findAccessibleForUser(
          id,
          organizationId,
          userId,
          role,
        );
        proposal = refreshed.proposal;
        memberSubgroupIds = refreshed.memberSubgroupIds;
      }
    }

    const org = await this.organizationsService.findById(organizationId);
    const restrictVoting = Boolean(org?.restrictVotingToSubgroup);
    const linkedProject =
      this.projectsService &&
      (proposal.stage === ProposalStage.IMPLEMENTED ||
        proposal.stage === ProposalStage.APPROVED)
        ? await this.projectsService.findBySourceProposalId(
            proposal.id,
            organizationId,
          )
        : null;

    return {
      ...proposal,
      linkedProject: linkedProject
        ? { id: linkedProject.id, name: linkedProject.name }
        : null,
      permissions: this.accessService.computePermissions(
        userId,
        role,
        memberSubgroupIds,
        proposal,
        restrictVoting,
      ),
    };
  }

  async update(
    id: string,
    organizationId: string,
    userId: string,
    role: string,
    dto: UpdateProposalDto,
  ) {
    const { proposal, memberSubgroupIds } = await this.findAccessibleForUser(
      id,
      organizationId,
      userId,
      role,
    );

    if (!this.accessService.canEditContent(userId, role, proposal)) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_PERMISSION,
        'You cannot edit this proposal in its current stage',
        403,
      );
    }

    if (dto.subgroupId !== undefined && dto.subgroupId !== null) {
      await this.assertValidSubgroupForAuthor(
        organizationId,
        userId,
        role,
        dto.subgroupId,
      );
    }

    const patch: Partial<Proposal> = {};
    if (dto.title !== undefined) patch.title = dto.title.trim();
    if (dto.description !== undefined) patch.description = dto.description.trim();
    if (dto.problemStatement !== undefined) {
      patch.problemStatement = dto.problemStatement?.trim() || null;
    }
    if (dto.expectedBenefits !== undefined) {
      patch.expectedBenefits = dto.expectedBenefits?.trim() || null;
    }
    if (dto.priorityLevel !== undefined) patch.priorityLevel = dto.priorityLevel;
    if (dto.estimatedCost !== undefined) {
      patch.estimatedCost = dto.estimatedCost?.trim() || null;
    }
    if (dto.estimatedImpact !== undefined) {
      patch.estimatedImpact = dto.estimatedImpact?.trim() || null;
    }
    if (dto.subgroupId !== undefined) patch.subgroupId = dto.subgroupId;

    if (Object.keys(patch).length > 0) {
      await this.dataSource.transaction(async (manager) => {
        await this.proposalsRepository.update(
          id,
          organizationId,
          patch,
          manager,
        );
        await this.governanceEventsRepository.create(
          {
            organizationId,
            proposalId: id,
            actorId: userId,
            eventType: GovernanceEventType.PROPOSAL_UPDATED,
            metadata: { changedFields: Object.keys(patch) },
          },
          manager,
        );
      });
    }

    const updated = await this.proposalsRepository.findByIdAndOrg(
      id,
      organizationId,
    );
    const org = await this.organizationsService.findById(organizationId);

    if (updated && updated.stage !== ProposalStage.DRAFT && Object.keys(patch).length > 0) {
      this.eventEmitter.emit(EventType.PROPOSAL_UPDATED, {
        type: EventType.PROPOSAL_UPDATED,
        payload: {
          entityId: id,
          title: updated.title,
          stage: updated.stage,
          subgroupId: updated.subgroupId,
          changedFields: Object.keys(patch),
        },
        occurredAt: new Date(),
        organizationId,
        triggeredBy: userId,
      } satisfies DomainEvent);
    }

    return {
      ...updated,
      permissions: this.accessService.computePermissions(
        userId,
        role,
        memberSubgroupIds,
        updated ?? proposal,
        Boolean(org?.restrictVotingToSubgroup),
      ),
    };
  }

  async transition(
    id: string,
    organizationId: string,
    userId: string,
    role: string,
    dto: TransitionProposalDto,
  ) {
    const { proposal, memberSubgroupIds } = await this.findAccessibleForUser(
      id,
      organizationId,
      userId,
      role,
    );

    const isSubmittingDraft =
      proposal.stage === ProposalStage.DRAFT &&
      dto.stage === ProposalStage.SUBMITTED;

    if (isSubmittingDraft) {
      if (proposal.creatorId !== userId) {
        throw new AppError(
          ErrorCodes.INSUFFICIENT_PERMISSION,
          'Only the creator can submit this draft',
          403,
        );
      }
    } else if (role !== Role.ADMIN) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_PERMISSION,
        'Only organization administrators can transition proposal stages',
        403,
      );
    }

    this.accessService.assertValidTransition(proposal.stage, dto.stage);

    const patch: Partial<Proposal> = { stage: dto.stage };
    const eventMetadata: Record<string, unknown> = {
      from: proposal.stage,
      to: dto.stage,
    };

    if (dto.stage === ProposalStage.VOTING) {
      const deadline = this.accessService.parseFutureDeadline(
        dto.votingEndsAt ?? proposal.votingEndsAt?.toISOString(),
      );
      const org = await this.organizationsService.findById(organizationId);
      patch.votingStartsAt = new Date();
      patch.votingEndsAt = deadline;
      patch.quorumPercentage =
        dto.quorumPercentage ??
        proposal.quorumPercentage ??
        org?.defaultQuorumPercentage ??
        0;
      patch.approvalThreshold =
        dto.approvalThreshold ??
        proposal.approvalThreshold ??
        org?.defaultApprovalThreshold ??
        50;
      eventMetadata.votingEndsAt = deadline.toISOString();
    }

    if (
      dto.stage === ProposalStage.APPROVED ||
      dto.stage === ProposalStage.REJECTED
    ) {
      patch.decidedBy = userId;
      patch.decidedAt = new Date();
      if (dto.decisionNotes !== undefined) {
        patch.decisionNotes = dto.decisionNotes.trim() || null;
        eventMetadata.decisionNotes = patch.decisionNotes;
      }
    }

    const previousStage = proposal.stage;

    await this.dataSource.transaction(async (manager) => {
      await this.proposalsRepository.update(
        id,
        organizationId,
        patch,
        manager,
      );
      await this.governanceEventsRepository.create(
        {
          organizationId,
          proposalId: id,
          actorId: userId,
          eventType: GovernanceEventType.STAGE_CHANGED,
          metadata: eventMetadata,
        },
        manager,
      );
    });

    const updated = await this.proposalsRepository.findByIdAndOrg(
      id,
      organizationId,
    );

    this.logger.log(
      `Proposal ${id} transitioned: ${previousStage} → ${dto.stage}`,
    );

    if (updated) {
      if (
        dto.stage === ProposalStage.VOTING &&
        updated.votingEndsAt &&
        this.queueService
      ) {
        const delay = Math.max(
          0,
          new Date(updated.votingEndsAt).getTime() - Date.now(),
        );
        try {
          await this.queueService.addJob(
            'governance:close-voting',
            { proposalId: id, organizationId },
            { delay, jobId: `close-voting-${id}` },
          );
        } catch (err: any) {
          this.logger.warn(
            `Failed to schedule voting deadline job for proposal ${id}: ${err?.message}`,
          );
        }
      }

      this.eventEmitter.emit(EventType.PROPOSAL_STAGE_CHANGED, {
        type: EventType.PROPOSAL_STAGE_CHANGED,
        payload: {
          entityId: id,
          title: updated.title,
          from: previousStage,
          to: dto.stage,
          stage: dto.stage,
          subgroupId: updated.subgroupId,
          creatorId: updated.creatorId,
          votingEndsAt: updated.votingEndsAt?.toISOString() ?? null,
        },
        occurredAt: new Date(),
        organizationId,
        triggeredBy: userId,
      } satisfies DomainEvent);
    }

    const orgSettings = await this.organizationsService.findById(organizationId);

    return {
      ...updated,
      permissions: this.accessService.computePermissions(
        userId,
        role,
        memberSubgroupIds,
        updated ?? { ...proposal, stage: dto.stage },
        Boolean(orgSettings?.restrictVotingToSubgroup),
      ),
    };
  }

  async remove(
    id: string,
    organizationId: string,
    userId: string,
    role: string,
  ): Promise<{ message: string }> {
    const { proposal } = await this.findAccessibleForUser(
      id,
      organizationId,
      userId,
      role,
    );

    if (!this.accessService.canDeleteProposal(userId, role, proposal)) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_PERMISSION,
        'You do not have permission to delete this proposal',
        403,
      );
    }

    await this.proposalsRepository.softDelete(id, organizationId);

    this.logger.log(`Proposal soft-deleted: ${id} in org ${organizationId}`);

    if (proposal.stage !== ProposalStage.DRAFT) {
      this.eventEmitter.emit(EventType.PROPOSAL_DELETED, {
        type: EventType.PROPOSAL_DELETED,
        payload: {
          entityId: id,
          title: proposal.title,
          subgroupId: proposal.subgroupId,
        },
        occurredAt: new Date(),
        organizationId,
        triggeredBy: userId,
      } satisfies DomainEvent);
    }

    return { message: 'Proposal deleted' };
  }

  async getTimeline(
    id: string,
    organizationId: string,
    userId: string,
    role: string,
    query: PaginationDto,
  ) {
    await this.findAccessibleForUser(id, organizationId, userId, role);

    const page = query.page ?? 1;
    const limit = query.limit ?? 30;
    const [data, total] =
      await this.governanceEventsRepository.findByProposalAndOrg(
        id,
        organizationId,
        page,
        limit,
      );

    return {
      data,
      meta: { page, total },
    };
  }

  async recordGovernanceEvent(
    organizationId: string,
    proposalId: string,
    actorId: string | null,
    eventType: GovernanceEventType | string,
    metadata?: Record<string, unknown>,
    manager?: EntityManager,
  ): Promise<GovernanceEvent> {
    return this.governanceEventsRepository.create(
      {
        organizationId,
        proposalId,
        actorId,
        eventType,
        metadata,
      },
      manager,
    );
  }

  async closeExpiredVotingProposal(proposalId: string): Promise<boolean> {
    const closed = await this.dataSource.transaction(async (manager) => {
      const updated = await this.proposalsRepository.closeExpiredVotingAtomic(
        proposalId,
        manager,
      );
      if (!updated) return null;

      await this.governanceEventsRepository.create(
        {
          organizationId: updated.organizationId,
          proposalId: updated.id,
          actorId: null,
          eventType: GovernanceEventType.STAGE_CHANGED,
          metadata: {
            from: ProposalStage.VOTING,
            to: ProposalStage.REVIEW,
            reason: 'voting_deadline_reached',
          },
        },
        manager,
      );

      return updated;
    });

    if (!closed) return false;

    this.logger.log(
      `Voting deadline reached for proposal ${closed.id}: voting → review`,
    );

    this.eventEmitter.emit(EventType.PROPOSAL_STAGE_CHANGED, {
      type: EventType.PROPOSAL_STAGE_CHANGED,
      payload: {
        entityId: closed.id,
        title: closed.title,
        from: ProposalStage.VOTING,
        to: ProposalStage.REVIEW,
        stage: ProposalStage.REVIEW,
        subgroupId: closed.subgroupId,
        creatorId: closed.creatorId,
        reason: 'voting_deadline_reached',
        votingEndsAt: closed.votingEndsAt
          ? new Date(closed.votingEndsAt).toISOString()
          : null,
      },
      occurredAt: new Date(),
      organizationId: closed.organizationId,
      triggeredBy: closed.creatorId,
    } satisfies DomainEvent);

    return true;
  }

  async sweepExpiredVotingDeadlines(): Promise<number> {
    const ids = await this.proposalsRepository.findExpiredActiveVotingIds(100);
    let closedCount = 0;
    for (const proposalId of ids) {
      const closed = await this.closeExpiredVotingProposal(proposalId);
      if (closed) closedCount += 1;
    }
    return closedCount;
  }

  async getProposalForAi(id: string, organizationId: string) {
    return this.proposalsRepository.findByIdAndOrg(id, organizationId);
  }

  async updateAiAnalysis(
    id: string,
    organizationId: string,
    patch: {
      aiStatus?: ProposalAiStatus;
      aiSummary?: string | null;
      aiCategory?: string | null;
    },
  ): Promise<void> {
    await this.proposalsRepository.update(id, organizationId, patch);
  }

  /**
   * Atomically converts an approved proposal into a Project + optional initial Milestone
   * + confirmed Tasks, marks any backing AI suggestion as accepted, and moves the
   * proposal stage to `implemented`. Human confirmation is mandatory (tasks array is required).
   */
  async convertToProject(
    id: string,
    organizationId: string,
    userId: string,
    role: string,
    dto: ConvertProposalDto,
  ) {
    if (role !== Role.ADMIN) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_PERMISSION,
        'Only organization administrators can convert approved proposals into projects',
        403,
      );
    }

    if (!this.projectsService || !this.tasksService) {
      throw new AppError(
        ErrorCodes.INTERNAL_ERROR,
        'Project conversion services are unavailable',
        500,
      );
    }

    await this.findAccessibleForUser(id, organizationId, userId, role);

    const committed = await this.dataSource.transaction(async (manager) => {
      const lockedRows: Array<{
        id: string;
        stage: string;
        title: string;
        subgroup_id: string | null;
        creator_id: string;
      }> = await manager.query(
        `SELECT "id", "stage", "title", "subgroup_id", "creator_id"
         FROM "proposals"
         WHERE "id" = $1
           AND "organization_id" = $2
           AND "deleted_at" IS NULL
         FOR UPDATE`,
        [id, organizationId],
      );

      const locked = lockedRows[0];
      if (!locked) {
        throw new AppError(
          ErrorCodes.PROPOSAL_NOT_FOUND,
          'Proposal not found',
          404,
        );
      }

      if (locked.stage === ProposalStage.IMPLEMENTED) {
        throw new AppError(
          ErrorCodes.PROPOSAL_ALREADY_IMPLEMENTED,
          'This proposal has already been converted into a project',
          409,
        );
      }

      if (locked.stage !== ProposalStage.APPROVED) {
        throw new AppError(
          ErrorCodes.INVALID_STAGE_TRANSITION,
          'Only approved proposals can be converted to projects',
          409,
        );
      }

      const existingProjectRows: Array<{ id: string }> = await manager.query(
        `SELECT "id"
         FROM "projects"
         WHERE "source_proposal_id" = $1
           AND "organization_id" = $2
           AND "deleted_at" IS NULL
         LIMIT 1`,
        [id, organizationId],
      );
      if (existingProjectRows.length > 0) {
        throw new AppError(
          ErrorCodes.PROPOSAL_ALREADY_IMPLEMENTED,
          'A project has already been created from this proposal',
          409,
        );
      }

      const project = await this.projectsService!.createFromProposal(
        {
          organizationId,
          createdBy: userId,
          name: dto.name,
          description: dto.description ?? null,
          sourceProposalId: id,
        },
        manager,
      );

      const milestone =
        dto.createMilestone && this.milestonesService
          ? await this.milestonesService.createWithManager(
              {
                organizationId,
                projectId: project.id,
                title: dto.milestoneTitle?.trim() || `${project.name} — Kickoff`,
                dueDate: dto.milestoneDueDate
                  ? new Date(dto.milestoneDueDate)
                  : null,
                createdBy: userId,
              },
              manager,
            )
          : null;

      const baseTime = Date.now();
      const tasks = await this.tasksService!.bulkCreateForProject(
        {
          projectId: project.id,
          organizationId,
          createdBy: userId,
          items: dto.tasks.map((t) => ({
            title: t.title,
            description: t.description ?? null,
            priority: t.priority,
            assignedTo: t.assignedTo ?? null,
            dueDate: t.dueDate
              ? new Date(t.dueDate)
              : t.estimatedDaysFromStart
                ? new Date(baseTime + t.estimatedDaysFromStart * 86_400_000)
                : null,
            milestoneId: milestone?.id ?? null,
          })),
        },
        manager,
      );

      await this.proposalsRepository.update(
        id,
        organizationId,
        { stage: ProposalStage.IMPLEMENTED },
        manager,
      );

      if (dto.suggestionId && this.aiOrchestratorService) {
        await this.aiOrchestratorService.markSuggestionAccepted(
          {
            suggestionId: dto.suggestionId,
            proposalId: id,
            organizationId,
            confirmedBy: userId,
            createdProjectId: project.id,
          },
          manager,
        );
      }

      await this.governanceEventsRepository.create(
        {
          organizationId,
          proposalId: id,
          actorId: userId,
          eventType: GovernanceEventType.PROPOSAL_CONVERTED_TO_PROJECT,
          metadata: {
            projectId: project.id,
            projectName: project.name,
            tasksCreated: tasks.length,
            milestoneId: milestone?.id ?? null,
            suggestionId: dto.suggestionId ?? null,
          },
        },
        manager,
      );

      return {
        project,
        milestone,
        tasks,
        proposalTitle: locked.title,
        subgroupId: locked.subgroup_id,
        creatorId: locked.creator_id,
      };
    });

    const now = new Date();

    this.eventEmitter.emit(EventType.PROJECT_CREATED, {
      type: EventType.PROJECT_CREATED,
      payload: {
        entityId: committed.project.id,
        sourceProposalId: id,
        snapshot: {
          name: committed.project.name,
          description: committed.project.description,
        },
      },
      occurredAt: now,
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    if (committed.milestone) {
      this.eventEmitter.emit(EventType.MILESTONE_CREATED, {
        type: EventType.MILESTONE_CREATED,
        payload: {
          entityId: committed.milestone.id,
          projectId: committed.project.id,
          snapshot: {
            title: committed.milestone.title,
            status: committed.milestone.status,
          },
        },
        occurredAt: now,
        organizationId,
        triggeredBy: userId,
      } satisfies DomainEvent);
    }

    for (const task of committed.tasks) {
      this.eventEmitter.emit(EventType.TASK_CREATED, {
        type: EventType.TASK_CREATED,
        payload: {
          entityId: task.id,
          snapshot: {
            title: task.title,
            status: task.status,
            priority: task.priority,
            projectId: committed.project.id,
            assignedTo: task.assignedTo || undefined,
          },
        },
        occurredAt: now,
        organizationId,
        triggeredBy: userId,
      } satisfies DomainEvent);
    }

    this.eventEmitter.emit(EventType.PROPOSAL_STAGE_CHANGED, {
      type: EventType.PROPOSAL_STAGE_CHANGED,
      payload: {
        entityId: id,
        title: committed.proposalTitle,
        from: ProposalStage.APPROVED,
        to: ProposalStage.IMPLEMENTED,
        stage: ProposalStage.IMPLEMENTED,
        subgroupId: committed.subgroupId,
        projectId: committed.project.id,
      },
      occurredAt: now,
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    this.eventEmitter.emit(EventType.PROPOSAL_IMPLEMENTED, {
      type: EventType.PROPOSAL_IMPLEMENTED,
      payload: {
        entityId: id,
        title: committed.proposalTitle,
        projectId: committed.project.id,
        projectName: committed.project.name,
        tasksCount: committed.tasks.length,
        subgroupId: committed.subgroupId,
        creatorId: committed.creatorId,
      },
      occurredAt: now,
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    this.logger.log(
      `Proposal ${id} converted into project ${committed.project.id} (${committed.tasks.length} tasks)`,
    );

    return {
      project: committed.project,
      milestone: committed.milestone,
      tasks: committed.tasks,
    };
  }

  private async assertValidSubgroupForAuthor(
    organizationId: string,
    userId: string,
    role: string,
    subgroupId: string,
  ): Promise<void> {
    const subgroup = await this.subgroupsService.findByIdAndOrg(
      subgroupId,
      organizationId,
    );
    if (!subgroup) {
      throw new AppError(
        ErrorCodes.INVALID_SUBGROUP,
        'Selected subgroup does not belong to this organization',
        400,
      );
    }

    if (role !== Role.ADMIN) {
      const isMember = await this.subgroupsService.isUserInSubgroup(
        userId,
        organizationId,
        subgroupId,
      );
      if (!isMember) {
        throw new AppError(
          ErrorCodes.SUBGROUP_ACCESS_DENIED,
          'You cannot create a proposal for a subgroup you do not belong to',
          403,
        );
      }
    }
  }
}
