import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityManager } from 'typeorm';
import {
  MilestonesRepository,
  MilestoneWithCounts,
} from '../repositories/milestones.repository';
import { ProjectsRepository } from '../repositories/projects.repository';
import { ProjectMilestone } from '../entities/project-milestone.entity';
import { CreateMilestoneDto, UpdateMilestoneDto } from '../dto';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType, Role } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

export interface MilestoneProgressDto extends MilestoneWithCounts {
  progressPercentage: number;
}

@Injectable()
export class MilestonesService {
  private readonly logger = new Logger(MilestonesService.name);

  constructor(
    private readonly milestonesRepository: MilestonesRepository,
    private readonly projectsRepository: ProjectsRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  private async ensureProjectExists(
    projectId: string,
    organizationId: string,
  ) {
    const project = await this.projectsRepository.findByIdAndOrg(
      projectId,
      organizationId,
    );
    if (!project) {
      throw new AppError(
        ErrorCodes.PROJECT_NOT_FOUND,
        'Project not found',
        404,
      );
    }
    return project;
  }

  async create(
    projectId: string,
    organizationId: string,
    userId: string,
    dto: CreateMilestoneDto,
  ): Promise<MilestoneProgressDto> {
    await this.ensureProjectExists(projectId, organizationId);

    const milestone = await this.milestonesRepository.create({
      organizationId,
      projectId,
      title: dto.title.trim(),
      description: dto.description?.trim() ?? null,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : null,
      status: 'open',
      createdBy: userId,
    });

    this.logger.log(
      `Milestone created: ${milestone.id} in project ${projectId}`,
    );

    this.eventEmitter.emit(EventType.MILESTONE_CREATED, {
      type: EventType.MILESTONE_CREATED,
      payload: {
        entityId: milestone.id,
        projectId,
        snapshot: { title: milestone.title, status: milestone.status },
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return Object.assign(milestone, {
      totalTasks: 0,
      completedTasks: 0,
      progressPercentage: 0,
    });
  }

  /**
   * Transactional helper invoked when converting an approved proposal into a project.
   * Caller emits domain events strictly after the DB transaction commits.
   */
  async createWithManager(
    data: {
      organizationId: string;
      projectId: string;
      title: string;
      description?: string | null;
      dueDate?: Date | null;
      createdBy: string;
    },
    manager: EntityManager,
  ): Promise<ProjectMilestone> {
    return this.milestonesRepository.create(
      {
        organizationId: data.organizationId,
        projectId: data.projectId,
        title: data.title.trim(),
        description: data.description?.trim() ?? null,
        dueDate: data.dueDate ?? null,
        status: 'open',
        createdBy: data.createdBy,
      },
      manager,
    );
  }

  async findAllByProject(
    projectId: string,
    organizationId: string,
  ): Promise<MilestoneProgressDto[]> {
    await this.ensureProjectExists(projectId, organizationId);
    const items = await this.milestonesRepository.findByProjectWithCounts(
      projectId,
      organizationId,
    );

    return items.map((item) => ({
      ...item,
      progressPercentage:
        item.totalTasks > 0
          ? Math.round((item.completedTasks / item.totalTasks) * 100)
          : item.status === 'completed'
            ? 100
            : 0,
    }));
  }

  async findOneForProject(
    id: string,
    projectId: string,
    organizationId: string,
  ): Promise<ProjectMilestone> {
    const milestone = await this.milestonesRepository.findByIdAndProject(
      id,
      projectId,
      organizationId,
    );
    if (!milestone) {
      throw new AppError(
        ErrorCodes.MILESTONE_NOT_FOUND,
        'Milestone not found',
        404,
      );
    }
    return milestone;
  }

  async update(
    id: string,
    projectId: string,
    organizationId: string,
    userId: string,
    role: string,
    dto: UpdateMilestoneDto,
  ): Promise<MilestoneProgressDto> {
    const project = await this.ensureProjectExists(projectId, organizationId);
    const milestone = await this.findOneForProject(id, projectId, organizationId);

    if (
      role !== Role.ADMIN &&
      milestone.createdBy !== userId &&
      project.createdBy !== userId
    ) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_ROLE,
        'Only admins, the project owner, or the milestone creator can update this milestone',
        403,
      );
    }

    const updateData: Partial<ProjectMilestone> = {};
    if (dto.title !== undefined) updateData.title = dto.title.trim();
    if (dto.description !== undefined) {
      updateData.description = dto.description?.trim() || null;
    }
    if (dto.dueDate !== undefined) {
      updateData.dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    }
    if (dto.status !== undefined) updateData.status = dto.status;

    await this.milestonesRepository.update(id, updateData);

    const updated = { ...milestone, ...updateData };

    this.eventEmitter.emit(EventType.MILESTONE_UPDATED, {
      type: EventType.MILESTONE_UPDATED,
      payload: {
        entityId: id,
        projectId,
        changes: dto,
        snapshot: { title: updated.title, status: updated.status },
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    const list = await this.findAllByProject(projectId, organizationId);
    const refreshed = list.find((m) => m.id === id);
    if (refreshed) return refreshed;

    return Object.assign(updated, {
      totalTasks: 0,
      completedTasks: 0,
      progressPercentage: updated.status === 'completed' ? 100 : 0,
    });
  }

  async remove(
    id: string,
    projectId: string,
    organizationId: string,
    userId: string,
    role: string,
  ): Promise<void> {
    const project = await this.ensureProjectExists(projectId, organizationId);
    const milestone = await this.findOneForProject(id, projectId, organizationId);

    if (
      role !== Role.ADMIN &&
      milestone.createdBy !== userId &&
      project.createdBy !== userId
    ) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_ROLE,
        'Only admins, the project owner, or the milestone creator can delete this milestone',
        403,
      );
    }

    await this.milestonesRepository.delete(id);

    this.eventEmitter.emit(EventType.MILESTONE_DELETED, {
      type: EventType.MILESTONE_DELETED,
      payload: {
        entityId: id,
        projectId,
        snapshot: { title: milestone.title },
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);
  }
}
