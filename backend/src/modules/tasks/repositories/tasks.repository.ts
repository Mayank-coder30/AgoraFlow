import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { Task } from '../entities/task.entity';
import { escapeLike } from '../../../shared/utils/sql.util';

interface TaskFilterParams {
  search?: string;
  status?: string;
  priority?: string;
  assignedTo?: string;
  milestoneId?: string;
  dueBefore?: string;
  dueAfter?: string;
}

@Injectable()
export class TasksRepository {
  constructor(
    @InjectRepository(Task)
    private readonly repo: Repository<Task>,
  ) {}

  async create(data: Partial<Task>, manager?: EntityManager): Promise<Task> {
    const repository = manager ? manager.getRepository(Task) : this.repo;
    const task = repository.create(data);
    return repository.save(task);
  }

  async bulkCreate(
    items: Partial<Task>[],
    manager?: EntityManager,
  ): Promise<Task[]> {
    if (items.length === 0) return [];
    const repository = manager ? manager.getRepository(Task) : this.repo;
    const entities = repository.create(items);
    return repository.save(entities);
  }

  async findByIdAndOrg(
    id: string,
    organizationId: string,
  ): Promise<Task | null> {
    return this.repo
      .createQueryBuilder('task')
      .innerJoin('task.project', 'project', 'project.deletedAt IS NULL')
      .where('task.id = :id', { id })
      .andWhere('task.organizationId = :organizationId', { organizationId })
      .getOne();
  }

  async findByProjectAndOrg(
    projectId: string,
    organizationId: string,
    filters: TaskFilterParams,
    page: number,
    limit: number,
  ): Promise<[Task[], number]> {
    const qb = this.repo
      .createQueryBuilder('task')
      .innerJoin('task.project', 'project', 'project.deletedAt IS NULL')
      .where('task.organizationId = :organizationId', { organizationId })
      .andWhere('task.projectId = :projectId', { projectId });

    this.applyFilters(qb, filters);

    return qb
      .orderBy('task.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
  }

  async findByOrg(
    organizationId: string,
    filters: TaskFilterParams,
    page: number,
    limit: number,
  ): Promise<[Task[], number]> {
    const qb = this.repo
      .createQueryBuilder('task')
      .innerJoin('task.project', 'project', 'project.deletedAt IS NULL')
      .where('task.organizationId = :organizationId', { organizationId });

    this.applyFilters(qb, filters);

    return qb
      .orderBy('task.createdAt', 'DESC')
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();
  }

  async update(id: string, data: Partial<Task>): Promise<void> {
    await this.repo.update(id, data);
  }

  async softDelete(id: string): Promise<void> {
    await this.repo.softDelete(id);
  }

  // TODO: add pg_trgm index on lower(title) for large datasets
  private applyFilters(
    qb: ReturnType<Repository<Task>['createQueryBuilder']>,
    filters: TaskFilterParams,
  ): void {
    if (filters.search) {
      const pattern = `%${escapeLike(filters.search.trim())}%`;
      qb.andWhere("task.title ILIKE :pattern ESCAPE '\\'", { pattern });
    }
    if (filters.status) {
      qb.andWhere('task.status = :status', { status: filters.status });
    }
    if (filters.priority) {
      qb.andWhere('task.priority = :priority', { priority: filters.priority });
    }
    if (filters.assignedTo) {
      qb.andWhere('task.assignedTo = :assignedTo', {
        assignedTo: filters.assignedTo,
      });
    }
    if (filters.milestoneId) {
      qb.andWhere('task.milestoneId = :milestoneId', {
        milestoneId: filters.milestoneId,
      });
    }
    if (filters.dueBefore) {
      qb.andWhere('task.dueDate <= :dueBefore', {
        dueBefore: filters.dueBefore,
      });
    }
    if (filters.dueAfter) {
      qb.andWhere('task.dueDate >= :dueAfter', {
        dueAfter: filters.dueAfter,
      });
    }
  }
}
