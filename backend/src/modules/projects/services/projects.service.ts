import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityManager } from 'typeorm';
import {
  ProjectProgressCounts,
  ProjectsRepository,
} from '../repositories/projects.repository';
import { CreateProjectDto, UpdateProjectDto, ListProjectsDto } from '../dto';
import { Project } from '../entities/project.entity';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType, Role } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

@Injectable()
export class ProjectsService {
  private readonly logger = new Logger(ProjectsService.name);

  constructor(
    private readonly projectsRepository: ProjectsRepository,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(
    organizationId: string,
    userId: string,
    dto: CreateProjectDto,
  ): Promise<Project> {
    const project = await this.projectsRepository.create({
      ...dto,
      organizationId,
      createdBy: userId,
    });

    this.logger.log(`Project created: ${project.id} in org ${organizationId}`);

    this.eventEmitter.emit(EventType.PROJECT_CREATED, {
      type: EventType.PROJECT_CREATED,
      payload: {
        entityId: project.id,
        snapshot: { name: project.name, description: project.description },
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return project;
  }

  /**
   * Transactional helper invoked when converting an approved proposal into a project.
   * Caller emits domain events strictly after the DB transaction commits.
   */
  async createFromProposal(
    data: {
      organizationId: string;
      createdBy: string;
      name: string;
      description?: string | null;
      sourceProposalId: string;
    },
    manager: EntityManager,
  ): Promise<Project> {
    return this.projectsRepository.create(
      {
        organizationId: data.organizationId,
        createdBy: data.createdBy,
        name: data.name.trim(),
        description: data.description?.trim() ?? null,
        sourceProposalId: data.sourceProposalId,
      },
      manager,
    );
  }

  async findBySourceProposalId(
    sourceProposalId: string,
    organizationId: string,
  ): Promise<Project | null> {
    return this.projectsRepository.findBySourceProposalId(
      sourceProposalId,
      organizationId,
    );
  }

  async getProgress(
    id: string,
    organizationId: string,
  ): Promise<ProjectProgressCounts & { progressPercentage: number }> {
    await this.findOne(id, organizationId);
    const counts = await this.projectsRepository.getProgressCounts(
      id,
      organizationId,
    );
    const progressPercentage =
      counts.totalTasks > 0
        ? Math.round((counts.doneTasks / counts.totalTasks) * 100)
        : 0;

    return { ...counts, progressPercentage };
  }

  async findAll(organizationId: string, query: ListProjectsDto) {
    const page = query.page ?? 1;
    const limit = query.limit ?? 20;
    const search = query.search?.trim() || undefined;

    const [data, total] = await this.projectsRepository.findByOrg(
      organizationId,
      page,
      limit,
      search,
    );

    return { data, meta: { page, total } };
  }

  async findOne(id: string, organizationId: string): Promise<Project> {
    const project = await this.projectsRepository.findByIdAndOrg(
      id,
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

  async update(
    id: string,
    organizationId: string,
    userId: string,
    role: string,
    dto: UpdateProjectDto,
  ): Promise<Project> {
    const project = await this.findOne(id, organizationId);

    if (role !== Role.ADMIN && project.createdBy !== userId) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_ROLE,
        'Only admins or the project creator can update this project',
        403,
      );
    }

    await this.projectsRepository.update(id, dto);

    this.logger.log(`Project updated: ${id}`);

    this.eventEmitter.emit(EventType.PROJECT_UPDATED, {
      type: EventType.PROJECT_UPDATED,
      payload: { entityId: id, changes: dto, snapshot: { name: project.name } },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return { ...project, ...dto };
  }

  async remove(
    id: string,
    organizationId: string,
    userId: string,
  ): Promise<void> {
    const project = await this.findOne(id, organizationId);
    const { deletedTasksCount } =
      await this.projectsRepository.softDeleteWithTasks(id, organizationId);

    this.logger.log(
      `Project deleted: ${id} (cascaded ${deletedTasksCount} tasks)`,
    );

    this.eventEmitter.emit(EventType.PROJECT_DELETED, {
      type: EventType.PROJECT_DELETED,
      payload: {
        entityId: id,
        deletedTasksCount,
        snapshot: { name: project.name },
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);
  }
}
