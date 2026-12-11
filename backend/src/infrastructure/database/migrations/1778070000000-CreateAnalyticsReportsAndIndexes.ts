import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAnalyticsReportsAndIndexes1778070000000
  implements MigrationInterface
{
  name = 'CreateAnalyticsReportsAndIndexes1778070000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "analytics_reports" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "generated_by" uuid NOT NULL,
        "window_days" integer NOT NULL DEFAULT 30,
        "report" jsonb NOT NULL,
        "model" character varying(60) NOT NULL,
        "prompt_tokens" integer NOT NULL DEFAULT 0,
        "completion_tokens" integer NOT NULL DEFAULT 0,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_analytics_reports" PRIMARY KEY ("id"),
        CONSTRAINT "FK_analytics_reports_org" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_analytics_reports_user" FOREIGN KEY ("generated_by") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_analytics_reports_org_created"
      ON "analytics_reports" ("organization_id", "created_at" DESC)
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_tasks_org_status_active"
      ON "tasks" ("organization_id", "status")
      WHERE "deleted_at" IS NULL
    `);

    await queryRunner.query(`
      CREATE INDEX IF NOT EXISTS "IDX_proposals_org_stage_decided"
      ON "proposals" ("organization_id", "stage", "decided_at")
      WHERE "deleted_at" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_proposals_org_stage_decided"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_tasks_org_status_active"`,
    );
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_analytics_reports_org_created"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "analytics_reports"`);
  }
}
