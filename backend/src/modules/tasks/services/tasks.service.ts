import { Injectable, Logger } from '@nestjs/common';
import { EventEmitter2 } from '@nestjs/event-emitter';
import { EntityManager } from 'typeorm';
import { TasksRepository } from '../repositories/tasks.repository';
import {
  DependencyTaskSummary,
  TaskDependenciesRepository,
} from '../repositories/task-dependencies.repository';
import { ProjectsService } from '../../projects/services/projects.service';
import { MilestonesService } from '../../projects/services/milestones.service';
import { MembershipsService } from '../../organizations/services/memberships.service';
import { OrganizationsService } from '../../organizations/services/organizations.service';
import { UsersService } from '../../users/services/users.service';
import { MailService } from '../../mail/mail.service';
import { CreateTaskDto, UpdateTaskDto, TaskFilterDto } from '../dto';
import { Task } from '../entities/task.entity';
import { AppError } from '../../../shared/errors/app-error';
import { ErrorCodes } from '../../../shared/errors/error-codes';
import { EventType, Role, TaskPriority, TaskStatus } from '../../../shared/enums';
import { DomainEvent } from '../../../shared/interfaces';

export interface BulkCreateTaskInput {
  title: string;
  description?: string | null;
  priority?: TaskPriority;
  assignedTo?: string | null;
  dueDate?: Date | null;
  milestoneId?: string | null;
}

@Injectable()
export class TasksService {
  private readonly logger = new Logger(TasksService.name);

  constructor(
    private readonly tasksRepository: TasksRepository,
    private readonly taskDependenciesRepository: TaskDependenciesRepository,
    private readonly projectsService: ProjectsService,
    private readonly milestonesService: MilestonesService,
    private readonly membershipsService: MembershipsService,
    private readonly organizationsService: OrganizationsService,
    private readonly usersService: UsersService,
    private readonly mailService: MailService,
    private readonly eventEmitter: EventEmitter2,
  ) {}

  async create(
    projectId: string,
    organizationId: string,
    userId: string,
    dto: CreateTaskDto,
  ): Promise<Task> {
    // Validates project exists AND belongs to this org
    await this.projectsService.findOne(projectId, organizationId);

    if (dto.milestoneId) {
      await this.milestonesService.findOneForProject(
        dto.milestoneId,
        projectId,
        organizationId,
      );
    }

    if (dto.assignedTo) {
      await this.validateAssignee(dto.assignedTo, organizationId);
    }

    const task = await this.tasksRepository.create({
      ...dto,
      dueDate: dto.dueDate ? new Date(dto.dueDate) : undefined,
      projectId,
      organizationId,
      createdBy: userId,
    });

    this.logger.log(`Task created: ${task.id} in project ${projectId}`);

    this.eventEmitter.emit(EventType.TASK_CREATED, {
      type: EventType.TASK_CREATED,
      payload: {
        entityId: task.id,
        snapshot: {
          title: task.title,
          status: task.status,
          priority: task.priority,
          projectId,
          assignedTo: task.assignedTo || undefined,
        },
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    if (dto.assignedTo) {
      this.sendTaskAssignedNotification(
        dto.assignedTo,
        task,
        projectId,
        organizationId,
        userId,
      ).catch((err: Error) =>
        this.logger.error(`Failed to send task-assigned email: ${err.message}`),
      );
    }

    return task;
  }

  /**
   * Transactional helper invoked when converting an approved proposal into a project.
   * Caller validates project existence in the same transaction and emits domain events
   * strictly after the DB transaction commits.
   */
  async bulkCreateForProject(
    data: {
      projectId: string;
      organizationId: string;
      createdBy: string;
      items: BulkCreateTaskInput[];
    },
    manager: EntityManager,
  ): Promise<Task[]> {
    const uniqueAssignees = Array.from(
      new Set(
        data.items
          .map((item) => item.assignedTo)
          .filter((id): id is string => Boolean(id)),
      ),
    );

    for (const assigneeId of uniqueAssignees) {
      await this.validateAssignee(assigneeId, data.organizationId);
    }

    return this.tasksRepository.bulkCreate(
      data.items.map((item) => ({
        projectId: data.projectId,
        organizationId: data.organizationId,
        createdBy: data.createdBy,
        title: item.title.trim(),
        description: item.description?.trim() ?? null,
        priority: item.priority ?? TaskPriority.MEDIUM,
        status: TaskStatus.TODO,
        assignedTo: item.assignedTo ?? null,
        dueDate: item.dueDate ?? null,
        milestoneId: item.milestoneId ?? null,
      })),
      manager,
    );
  }

  async findByProject(
    projectId: string,
    organizationId: string,
    filters: TaskFilterDto,
  ) {
    await this.projectsService.findOne(projectId, organizationId);

    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;

    const [[tasks, total], blockerCounts] = await Promise.all([
      this.tasksRepository.findByProjectAndOrg(
        projectId,
        organizationId,
        filters,
        page,
        limit,
      ),
      this.taskDependenciesRepository.findIncompleteBlockerCountsForProject(
        projectId,
        organizationId,
      ),
    ]);

    const data = tasks.map((task) =>
      Object.assign(task, {
        incompleteBlockerCount: blockerCounts.get(task.id) ?? 0,
      }),
    );

    return { data, meta: { page, total } };
  }

  async findAll(organizationId: string, filters: TaskFilterDto) {
    const page = filters.page ?? 1;
    const limit = filters.limit ?? 20;

    const [data, total] = await this.tasksRepository.findByOrg(
      organizationId,
      filters,
      page,
      limit,
    );

    return { data, meta: { page, total } };
  }

  async findOne(id: string, organizationId: string): Promise<Task> {
    const task = await this.tasksRepository.findByIdAndOrg(id, organizationId);

    if (!task) {
      throw new AppError(ErrorCodes.TASK_NOT_FOUND, 'Task not found', 404);
    }

    return task;
  }

  async update(
    id: string,
    organizationId: string,
    userId: string,
    dto: UpdateTaskDto,
  ): Promise<Task> {
    const task = await this.findOne(id, organizationId);

    if (dto.assignedTo) {
      await this.validateAssignee(dto.assignedTo, organizationId);
    }

    if (dto.milestoneId) {
      await this.milestonesService.findOneForProject(
        dto.milestoneId,
        task.projectId,
        organizationId,
      );
    }

    if (dto.status === TaskStatus.DONE && task.status !== TaskStatus.DONE) {
      const incompleteBlockers =
        await this.taskDependenciesRepository.findIncompleteBlockers(
          id,
          organizationId,
        );
      if (incompleteBlockers.length > 0) {
        throw new AppError(
          ErrorCodes.TASK_BLOCKED_BY_DEPENDENCY,
          'Cannot complete task while blocking tasks remain incomplete',
          409,
          { blockers: incompleteBlockers },
        );
      }
    }

    const updateData: Partial<Task> = {};
    if (dto.title !== undefined) updateData.title = dto.title;
    if (dto.description !== undefined) updateData.description = dto.description;
    if (dto.status !== undefined) updateData.status = dto.status;
    if (dto.priority !== undefined) updateData.priority = dto.priority;
    if (dto.dueDate !== undefined) {
      updateData.dueDate = dto.dueDate ? new Date(dto.dueDate) : null;
    }
    if ('assignedTo' in dto) {
      updateData.assignedTo =
        dto.assignedTo === null || dto.assignedTo === ''
          ? null
          : dto.assignedTo;
    }
    if ('milestoneId' in dto) {
      updateData.milestoneId =
        dto.milestoneId === null || dto.milestoneId === ''
          ? null
          : dto.milestoneId;
    }

    await this.tasksRepository.update(id, updateData);

    const updatedTask = { ...task, ...updateData } as Task;

    this.logger.log(`Task updated: ${id}`);

    this.eventEmitter.emit(EventType.TASK_UPDATED, {
      type: EventType.TASK_UPDATED,
      payload: {
        entityId: id,
        changes: dto,
        snapshot: {
          title: updatedTask.title,
          status: updatedTask.status,
          statusBefore: task.status,
          assignedTo: updatedTask.assignedTo ?? undefined,
          projectId: task.projectId,
        },
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    if (dto.assignedTo && dto.assignedTo !== task.assignedTo) {
      this.sendTaskAssignedNotification(
        dto.assignedTo,
        updatedTask,
        task.projectId,
        organizationId,
        userId,
      ).catch((err: Error) =>
        this.logger.error(`Failed to send task-assigned email: ${err.message}`),
      );
    }

    return updatedTask;
  }

  async remove(
    id: string,
    organizationId: string,
    userId: string,
    role: string,
  ): Promise<void> {
    const task = await this.findOne(id, organizationId);

    if (role !== Role.ADMIN && task.createdBy !== userId) {
      throw new AppError(
        ErrorCodes.INSUFFICIENT_ROLE,
        'Only admins or the task creator can delete this task',
        403,
      );
    }

    await this.tasksRepository.softDelete(id);

    this.logger.log(`Task deleted: ${id}`);

    this.eventEmitter.emit(EventType.TASK_DELETED, {
      type: EventType.TASK_DELETED,
      payload: {
        entityId: id,
        snapshot: { title: task.title, projectId: task.projectId },
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);
  }

  async getDependencies(
    taskId: string,
    organizationId: string,
  ): Promise<{
    blockedBy: DependencyTaskSummary[];
    blocking: DependencyTaskSummary[];
  }> {
    await this.findOne(taskId, organizationId);
    return this.taskDependenciesRepository.findDependenciesForTask(
      taskId,
      organizationId,
    );
  }

  async addDependency(
    taskId: string,
    dependsOnTaskId: string,
    organizationId: string,
    userId: string,
  ) {
    if (taskId === dependsOnTaskId) {
      throw new AppError(
        ErrorCodes.INVALID_TASK_DEPENDENCY,
        'A task cannot depend on itself',
        400,
      );
    }

    const [task, blocker] = await Promise.all([
      this.findOne(taskId, organizationId),
      this.findOne(dependsOnTaskId, organizationId),
    ]);

    if (task.projectId !== blocker.projectId) {
      throw new AppError(
        ErrorCodes.INVALID_TASK_DEPENDENCY,
        'Task dependencies must belong to the same project',
        400,
      );
    }

    const existing = await this.taskDependenciesRepository.findPair(
      taskId,
      dependsOnTaskId,
      organizationId,
    );
    if (existing) {
      throw new AppError(
        ErrorCodes.INVALID_TASK_DEPENDENCY,
        'Dependency already exists',
        409,
      );
    }

    // Cycle check: if dependsOnTaskId can already reach taskId via dependencies, adding
    // (taskId -> dependsOnTaskId) introduces a cycle.
    const edges = await this.taskDependenciesRepository.findEdgesByProject(
      task.projectId,
      organizationId,
    );
    const adj = new Map<string, string[]>();
    for (const edge of edges) {
      const list = adj.get(edge.taskId) ?? [];
      list.push(edge.dependsOnTaskId);
      adj.set(edge.taskId, list);
    }

    const visited = new Set<string>();
    const queue = [dependsOnTaskId];
    while (queue.length > 0) {
      const current = queue.shift()!;
      if (current === taskId) {
        throw new AppError(
          ErrorCodes.TASK_DEPENDENCY_CYCLE,
          'Adding this dependency would create a circular dependency',
          409,
        );
      }
      if (visited.has(current)) continue;
      visited.add(current);
      for (const next of adj.get(current) ?? []) {
        if (!visited.has(next)) {
          queue.push(next);
        }
      }
    }

    await this.taskDependenciesRepository.create({
      organizationId,
      taskId,
      dependsOnTaskId,
      createdBy: userId,
    });

    this.eventEmitter.emit(EventType.TASK_DEPENDENCY_ADDED, {
      type: EventType.TASK_DEPENDENCY_ADDED,
      payload: {
        entityId: taskId,
        projectId: task.projectId,
        dependsOnTaskId,
        snapshot: {
          title: task.title,
          dependsOnTitle: blocker.title,
        },
      },
      occurredAt: new Date(),
      organizationId,
      triggeredBy: userId,
    } satisfies DomainEvent);

    return this.taskDependenciesRepository.findDependenciesForTask(
      taskId,
      organizationId,
    );
  }

  async removeDependency(
    taskId: string,
    dependsOnTaskId: string,
    organizationId: string,
    userId: string,
  ): Promise<{
    blockedBy: DependencyTaskSummary[];
    blocking: DependencyTaskSummary[];
  }> {
    const task = await this.findOne(taskId, organizationId);
    const affected = await this.taskDependenciesRepository.deletePair(
      taskId,
      dependsOnTaskId,
      organizationId,
    );

    if (affected > 0) {
      this.eventEmitter.emit(EventType.TASK_DEPENDENCY_REMOVED, {
        type: EventType.TASK_DEPENDENCY_REMOVED,
        payload: {
          entityId: taskId,
          projectId: task.projectId,
          dependsOnTaskId,
          snapshot: { title: task.title },
        },
        occurredAt: new Date(),
        organizationId,
        triggeredBy: userId,
      } satisfies DomainEvent);
    }

    return this.taskDependenciesRepository.findDependenciesForTask(
      taskId,
      organizationId,
    );
  }

  private async validateAssignee(
    userId: string,
    organizationId: string,
  ): Promise<void> {
    const membership = await this.membershipsService.getMembership(
      userId,
      organizationId,
    );

    if (!membership) {
      throw new AppError(
        ErrorCodes.INVALID_ASSIGNEE,
        'Assignee is not a member of this organization',
        400,
      );
    }
  }

  private async sendTaskAssignedNotification(
    assigneeId: string,
    task: Task,
    projectId: string,
    organizationId: string,
    assignerId: string,
  ): Promise<void> {
    const [assignee, assigner, org, project] = await Promise.all([
      this.usersService.findById(assigneeId),
      this.usersService.findById(assignerId),
      this.organizationsService.findById(organizationId),
      this.projectsService.findOne(projectId, organizationId).catch(() => null),
    ]);

    if (!assignee?.email) {
      return;
    }

    await this.mailService.sendTaskAssignedEmail({
      recipientEmail: assignee.email,
      recipientName: assignee.firstName,
      taskTitle: task.title,
      taskDescription: task.description || undefined,
      projectName: project?.name,
      dueDate: task.dueDate
        ? new Date(task.dueDate).toLocaleDateString()
        : undefined,
      priority: task.priority,
      assignerName: assigner
        ? `${assigner.firstName} ${assigner.lastName}`
        : undefined,
      organizationName: org?.name || 'your organization',
      taskId: task.id,
    });
  }
}
