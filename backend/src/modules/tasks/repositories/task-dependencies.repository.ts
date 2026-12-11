import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { TaskDependency } from '../entities/task-dependency.entity';

export interface DependencyTaskSummary {
  id: string;
  title: string;
  status: string;
  priority: string;
  projectId: string;
}

@Injectable()
export class TaskDependenciesRepository {
  constructor(
    @InjectRepository(TaskDependency)
    private readonly repo: Repository<TaskDependency>,
  ) {}

  async create(data: {
    organizationId: string;
    taskId: string;
    dependsOnTaskId: string;
    createdBy: string;
  }): Promise<TaskDependency> {
    const entity = this.repo.create(data);
    return this.repo.save(entity);
  }

  async findPair(
    taskId: string,
    dependsOnTaskId: string,
    organizationId: string,
  ): Promise<TaskDependency | null> {
    return this.repo.findOne({
      where: { taskId, dependsOnTaskId, organizationId },
    });
  }

  async findEdgesByProject(
    projectId: string,
    organizationId: string,
  ): Promise<Array<{ taskId: string; dependsOnTaskId: string }>> {
    const rows: Array<{ task_id: string; depends_on_task_id: string }> =
      await this.repo.query(
        `SELECT td."task_id", td."depends_on_task_id"
         FROM "task_dependencies" td
         INNER JOIN "tasks" t ON t."id" = td."task_id" AND t."deleted_at" IS NULL
         INNER JOIN "tasks" dep ON dep."id" = td."depends_on_task_id" AND dep."deleted_at" IS NULL
         WHERE td."organization_id" = $1
           AND t."project_id" = $2
           AND dep."project_id" = $2`,
        [organizationId, projectId],
      );

    return rows.map((r) => ({
      taskId: r.task_id,
      dependsOnTaskId: r.depends_on_task_id,
    }));
  }

  async findDependenciesForTask(
    taskId: string,
    organizationId: string,
  ): Promise<{
    blockedBy: DependencyTaskSummary[];
    blocking: DependencyTaskSummary[];
  }> {
    const [blockedByRows, blockingRows]: [
      Array<{
        id: string;
        title: string;
        status: string;
        priority: string;
        project_id: string;
      }>,
      Array<{
        id: string;
        title: string;
        status: string;
        priority: string;
        project_id: string;
      }>,
    ] = await Promise.all([
      this.repo.query(
        `SELECT dep."id", dep."title", dep."status", dep."priority", dep."project_id"
         FROM "task_dependencies" td
         INNER JOIN "tasks" dep ON dep."id" = td."depends_on_task_id"
         INNER JOIN "projects" p ON p."id" = dep."project_id" AND p."deleted_at" IS NULL
         WHERE td."task_id" = $1
           AND td."organization_id" = $2
           AND dep."deleted_at" IS NULL
         ORDER BY td."created_at" ASC`,
        [taskId, organizationId],
      ),
      this.repo.query(
        `SELECT child."id", child."title", child."status", child."priority", child."project_id"
         FROM "task_dependencies" td
         INNER JOIN "tasks" child ON child."id" = td."task_id"
         INNER JOIN "projects" p ON p."id" = child."project_id" AND p."deleted_at" IS NULL
         WHERE td."depends_on_task_id" = $1
           AND td."organization_id" = $2
           AND child."deleted_at" IS NULL
         ORDER BY td."created_at" ASC`,
        [taskId, organizationId],
      ),
    ]);

    const mapRow = (row: {
      id: string;
      title: string;
      status: string;
      priority: string;
      project_id: string;
    }): DependencyTaskSummary => ({
      id: row.id,
      title: row.title,
      status: row.status,
      priority: row.priority,
      projectId: row.project_id,
    });

    return {
      blockedBy: blockedByRows.map(mapRow),
      blocking: blockingRows.map(mapRow),
    };
  }

  async findIncompleteBlockers(
    taskId: string,
    organizationId: string,
  ): Promise<DependencyTaskSummary[]> {
    const rows: Array<{
      id: string;
      title: string;
      status: string;
      priority: string;
      project_id: string;
    }> = await this.repo.query(
      `SELECT dep."id", dep."title", dep."status", dep."priority", dep."project_id"
       FROM "task_dependencies" td
       INNER JOIN "tasks" dep ON dep."id" = td."depends_on_task_id"
       INNER JOIN "projects" p ON p."id" = dep."project_id" AND p."deleted_at" IS NULL
       WHERE td."task_id" = $1
         AND td."organization_id" = $2
         AND dep."deleted_at" IS NULL
         AND dep."status" <> 'done'`,
      [taskId, organizationId],
    );

    return rows.map((r) => ({
      id: r.id,
      title: r.title,
      status: r.status,
      priority: r.priority,
      projectId: r.project_id,
    }));
  }

  async findIncompleteBlockerCountsForProject(
    projectId: string,
    organizationId: string,
  ): Promise<Map<string, number>> {
    const rows: Array<{ task_id: string; blocker_count: string }> =
      await this.repo.query(
        `SELECT td."task_id", COUNT(*) AS "blocker_count"
         FROM "task_dependencies" td
         INNER JOIN "tasks" t ON t."id" = td."task_id" AND t."deleted_at" IS NULL
         INNER JOIN "tasks" dep ON dep."id" = td."depends_on_task_id" AND dep."deleted_at" IS NULL
         WHERE td."organization_id" = $1
           AND t."project_id" = $2
           AND dep."status" <> 'done'
         GROUP BY td."task_id"`,
        [organizationId, projectId],
      );

    return new Map(
      rows.map((r) => [r.task_id, parseInt(r.blocker_count ?? '0', 10)]),
    );
  }

  async deletePair(
    taskId: string,
    dependsOnTaskId: string,
    organizationId: string,
  ): Promise<number> {
    const result = await this.repo.delete({
      taskId,
      dependsOnTaskId,
      organizationId,
    });
    return result.affected ?? 0;
  }
}
