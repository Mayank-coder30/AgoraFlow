import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Brackets, DataSource, EntityManager, Repository } from 'typeorm';
import { Project } from '../entities/project.entity';
import { escapeLike } from '../../../shared/utils/sql.util';

export interface ProjectProgressCounts {
  totalTasks: number;
  todoTasks: number;
  inProgressTasks: number;
  doneTasks: number;
  overdueTasks: number;
  totalMilestones: number;
  completedMilestones: number;
}

@Injectable()
export class ProjectsRepository {
  constructor(
    @InjectRepository(Project)
    private readonly repo: Repository<Project>,
    private readonly dataSource: DataSource,
  ) {}

  async create(
    data: Partial<Project>,
    manager?: EntityManager,
  ): Promise<Project> {
    const repository = manager ? manager.getRepository(Project) : this.repo;
    const project = repository.create(data);
    return repository.save(project);
  }

  async findByIdAndOrg(
    id: string,
    organizationId: string,
  ): Promise<Project | null> {
    return this.repo.findOne({ where: { id, organizationId } });
  }

  async findBySourceProposalId(
    sourceProposalId: string,
    organizationId: string,
  ): Promise<Project | null> {
    return this.repo.findOne({
      where: { sourceProposalId, organizationId },
    });
  }

  // TODO: add pg_trgm index on lower(name), lower(description) for large datasets
  async findByOrg(
    organizationId: string,
    page: number,
    limit: number,
    search?: string,
  ): Promise<[Project[], number]> {
    const qb = this.repo
      .createQueryBuilder('project')
      .where('project.organization_id = :organizationId', { organizationId })
      .andWhere('project.deleted_at IS NULL');

    if (search) {
      const pattern = `%${escapeLike(search)}%`;
      qb.andWhere(
        new Brackets((b) => {
          b.where("project.name ILIKE :pattern ESCAPE '\\'", {
            pattern,
          }).orWhere("project.description ILIKE :pattern ESCAPE '\\'", {
            pattern,
          });
        }),
      );
    }

    qb.orderBy('project.created_at', 'DESC')
      .skip((page - 1) * limit)
      .take(limit);

    return qb.getManyAndCount();
  }

  async getProgressCounts(
    projectId: string,
    organizationId: string,
  ): Promise<ProjectProgressCounts> {
    const [taskRows, milestoneRows] = await Promise.all([
      this.repo.query(
        `SELECT
           COUNT(*) AS "total_tasks",
           COUNT(*) FILTER (WHERE "status" = 'todo') AS "todo_tasks",
           COUNT(*) FILTER (WHERE "status" = 'in_progress') AS "in_progress_tasks",
           COUNT(*) FILTER (WHERE "status" = 'done') AS "done_tasks",
           COUNT(*) FILTER (WHERE "status" <> 'done' AND "due_date" IS NOT NULL AND "due_date" < CURRENT_DATE) AS "overdue_tasks"
         FROM "tasks"
         WHERE "project_id" = $1
           AND "organization_id" = $2
           AND "deleted_at" IS NULL`,
        [projectId, organizationId],
      ),
      this.repo.query(
        `SELECT
           COUNT(*) AS "total_milestones",
           COUNT(*) FILTER (WHERE "status" = 'completed') AS "completed_milestones"
         FROM "project_milestones"
         WHERE "project_id" = $1
           AND "organization_id" = $2`,
        [projectId, organizationId],
      ),
    ]);

    const t = taskRows[0] ?? {};
    const m = milestoneRows[0] ?? {};

    return {
      totalTasks: parseInt(t.total_tasks ?? '0', 10),
      todoTasks: parseInt(t.todo_tasks ?? '0', 10),
      inProgressTasks: parseInt(t.in_progress_tasks ?? '0', 10),
      doneTasks: parseInt(t.done_tasks ?? '0', 10),
      overdueTasks: parseInt(t.overdue_tasks ?? '0', 10),
      totalMilestones: parseInt(m.total_milestones ?? '0', 10),
      completedMilestones: parseInt(m.completed_milestones ?? '0', 10),
    };
  }

  async update(id: string, data: Partial<Project>): Promise<void> {
    await this.repo.update(id, data);
  }

  async softDeleteWithTasks(
    id: string,
    organizationId: string,
  ): Promise<{ deletedTasksCount: number }> {
    return this.dataSource.transaction(async (manager) => {
      const deletedTasks: Array<{ id: string }> = await manager.query(
        `UPDATE "tasks"
         SET "deleted_at" = now(), "updated_at" = now()
         WHERE "project_id" = $1
           AND "organization_id" = $2
           AND "deleted_at" IS NULL
         RETURNING "id"`,
        [id, organizationId],
      );

      await manager.softDelete(Project, { id, organizationId });

      return {
        deletedTasksCount: Array.isArray(deletedTasks)
          ? deletedTasks.length
          : 0,
      };
    });
  }

  async softDelete(id: string): Promise<void> {
    await this.repo.softDelete(id);
  }
}
