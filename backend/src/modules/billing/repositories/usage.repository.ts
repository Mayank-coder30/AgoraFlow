import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { OrganizationUsage } from '../entities/organization-usage.entity';

type UsageField = 'projectsCount' | 'membersCount' | 'tasksCount';

const fieldToColumn: Record<UsageField, string> = {
  projectsCount: 'projects_count',
  membersCount: 'members_count',
  tasksCount: 'tasks_count',
};

@Injectable()
export class UsageRepository {
  constructor(
    @InjectRepository(OrganizationUsage)
    private readonly repo: Repository<OrganizationUsage>,
  ) {}

  async findByOrgId(
    organizationId: string,
  ): Promise<OrganizationUsage | null> {
    return this.repo.findOne({ where: { organizationId } });
  }

  async createForOrg(organizationId: string): Promise<OrganizationUsage> {
    // UPSERT: prevents race condition on concurrent init
    await this.repo
      .createQueryBuilder()
      .insert()
      .values({ organizationId })
      .orIgnore()
      .execute();

    return this.repo.findOneOrFail({ where: { organizationId } });
  }

  async increment(organizationId: string, field: UsageField): Promise<void> {
    const col = fieldToColumn[field];
    await this.repo
      .createQueryBuilder()
      .update()
      .set({ [field]: () => `"${col}" + 1` })
      .where('organization_id = :organizationId', { organizationId })
      .execute();
  }

  async decrement(organizationId: string, field: UsageField): Promise<void> {
    await this.decrementBy(organizationId, field, 1);
  }

  async decrementBy(
    organizationId: string,
    field: UsageField,
    amount: number,
  ): Promise<void> {
    if (amount <= 0) return;
    const col = fieldToColumn[field];
    await this.repo
      .createQueryBuilder()
      .update()
      .set({ [field]: () => `GREATEST("${col}" - :amount, 0)` })
      .where('organization_id = :organizationId', {
        organizationId,
        amount: Math.floor(amount),
      })
      .execute();
  }

  /**
   * Atomic limit check + increment. Returns true if allowed, false if limit exceeded.
   * Uses conditional UPDATE to prevent race conditions.
   */
  async checkAndIncrement(
    organizationId: string,
    field: UsageField,
    limit: number,
  ): Promise<boolean> {
    const col = fieldToColumn[field];
    const result = await this.repo
      .createQueryBuilder()
      .update()
      .set({ [field]: () => `"${col}" + 1` })
      .where('organization_id = :organizationId', { organizationId })
      .andWhere(`"${col}" < :limit`, { limit })
      .execute();

    return (result.affected ?? 0) > 0;
  }

  /**
   * Atomically resets monthly counter on a new calendar month and checks + increments AI usage.
   */
  async checkAndIncrementAiJobs(
    organizationId: string,
    limit: number,
  ): Promise<boolean> {
    const raw = await this.repo.query(
      `UPDATE "organization_usage"
       SET
         "ai_jobs_monthly_count" = CASE
           WHEN "usage_period_start" < date_trunc('month', now()) THEN 1
           ELSE "ai_jobs_monthly_count" + 1
         END,
         "usage_period_start" = CASE
           WHEN "usage_period_start" < date_trunc('month', now()) THEN date_trunc('month', now())
           ELSE "usage_period_start"
         END,
         "updated_at" = now()
       WHERE "organization_id" = $1
         AND (
           "usage_period_start" < date_trunc('month', now())
           OR "ai_jobs_monthly_count" < $2
         )
       RETURNING "id"`,
      [organizationId, limit],
    );

    const rows = Array.isArray(raw?.[0])
      ? raw[0]
      : Array.isArray(raw)
        ? raw
        : [];
    return rows.length > 0;
  }

  async updateCounts(
    organizationId: string,
    counts: {
      projectsCount: number;
      membersCount: number;
      tasksCount: number;
    },
  ): Promise<void> {
    await this.repo.update(
      { organizationId },
      {
        projectsCount: counts.projectsCount,
        membersCount: counts.membersCount,
        tasksCount: counts.tasksCount,
      },
    );
  }
}
