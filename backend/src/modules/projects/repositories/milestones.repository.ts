import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { EntityManager, Repository } from 'typeorm';
import { ProjectMilestone } from '../entities/project-milestone.entity';

export interface MilestoneWithCounts extends ProjectMilestone {
  totalTasks: number;
  completedTasks: number;
}

@Injectable()
export class MilestonesRepository {
  constructor(
    @InjectRepository(ProjectMilestone)
    private readonly repo: Repository<ProjectMilestone>,
  ) {}

  async create(
    data: Partial<ProjectMilestone>,
    manager?: EntityManager,
  ): Promise<ProjectMilestone> {
    const repository = manager
      ? manager.getRepository(ProjectMilestone)
      : this.repo;
    const entity = repository.create(data);
    return repository.save(entity);
  }

  async findByIdAndProject(
    id: string,
    projectId: string,
    organizationId: string,
  ): Promise<ProjectMilestone | null> {
    return this.repo.findOne({ where: { id, projectId, organizationId } });
  }

  async findByProjectWithCounts(
    projectId: string,
    organizationId: string,
  ): Promise<MilestoneWithCounts[]> {
    const milestones = await this.repo.find({
      where: { projectId, organizationId },
      order: { dueDate: 'ASC', createdAt: 'ASC' },
    });

    if (milestones.length === 0) return [];

    const rows: Array<{
      milestone_id: string;
      total_tasks: string;
      completed_tasks: string;
    }> = await this.repo.query(
      `SELECT
         "milestone_id",
         COUNT(*) AS "total_tasks",
         COUNT(*) FILTER (WHERE "status" = 'done') AS "completed_tasks"
       FROM "tasks"
       WHERE "project_id" = $1
         AND "organization_id" = $2
         AND "milestone_id" IS NOT NULL
         AND "deleted_at" IS NULL
       GROUP BY "milestone_id"`,
      [projectId, organizationId],
    );

    const countsMap = new Map(
      rows.map((r) => [
        r.milestone_id,
        {
          totalTasks: parseInt(r.total_tasks ?? '0', 10),
          completedTasks: parseInt(r.completed_tasks ?? '0', 10),
        },
      ]),
    );

    return milestones.map((m) => {
      const counts = countsMap.get(m.id) ?? {
        totalTasks: 0,
        completedTasks: 0,
      };
      return Object.assign(m, counts);
    });
  }

  async update(id: string, data: Partial<ProjectMilestone>): Promise<void> {
    await this.repo.update(id, data);
  }

  async delete(id: string): Promise<void> {
    await this.repo.delete(id);
  }
}
