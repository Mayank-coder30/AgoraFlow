import { MigrationInterface, QueryRunner } from 'typeorm';

export class ProjectMilestonesDependenciesAndProposalLink1778060000000
  implements MigrationInterface
{
  name = 'ProjectMilestonesDependenciesAndProposalLink1778060000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Link projects back to source approved proposal (one project per proposal)
    await queryRunner.query(
      `ALTER TABLE "projects" ADD "source_proposal_id" uuid`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" ADD CONSTRAINT "UQ_projects_source_proposal_id" UNIQUE ("source_proposal_id")`,
    );
    await queryRunner.query(`
      ALTER TABLE "projects"
      ADD CONSTRAINT "FK_projects_source_proposal"
      FOREIGN KEY ("source_proposal_id") REFERENCES "proposals"("id") ON DELETE SET NULL
    `);

    // 2. Project milestones table
    await queryRunner.query(`
      CREATE TABLE "project_milestones" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "project_id" uuid NOT NULL,
        "title" character varying(200) NOT NULL,
        "description" text,
        "due_date" date,
        "status" character varying(20) NOT NULL DEFAULT 'open',
        "created_by" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_project_milestones" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_project_milestone_status" CHECK ("status" IN ('open', 'completed')),
        CONSTRAINT "FK_project_milestones_org" FOREIGN KEY ("organization_id")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_project_milestones_project" FOREIGN KEY ("project_id")
          REFERENCES "projects"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_project_milestones_creator" FOREIGN KEY ("created_by")
          REFERENCES "users"("id") ON DELETE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_project_milestones_org_proj" ON "project_milestones" ("organization_id", "project_id")`,
    );

    // 3. Tasks milestone column
    await queryRunner.query(`ALTER TABLE "tasks" ADD "milestone_id" uuid`);
    await queryRunner.query(`
      ALTER TABLE "tasks"
      ADD CONSTRAINT "FK_tasks_milestone"
      FOREIGN KEY ("milestone_id") REFERENCES "project_milestones"("id") ON DELETE SET NULL
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_tasks_org_milestone" ON "tasks" ("organization_id", "milestone_id")`,
    );

    // 4. Task dependencies table
    await queryRunner.query(`
      CREATE TABLE "task_dependencies" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "task_id" uuid NOT NULL,
        "depends_on_task_id" uuid NOT NULL,
        "created_by" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_task_dependencies" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_task_dependency_pair" UNIQUE ("task_id", "depends_on_task_id"),
        CONSTRAINT "CHK_task_dependency_no_self" CHECK ("task_id" <> "depends_on_task_id"),
        CONSTRAINT "FK_task_dependencies_org" FOREIGN KEY ("organization_id")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_task_dependencies_task" FOREIGN KEY ("task_id")
          REFERENCES "tasks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_task_dependencies_blocker" FOREIGN KEY ("depends_on_task_id")
          REFERENCES "tasks"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_task_dependencies_creator" FOREIGN KEY ("created_by")
          REFERENCES "users"("id") ON DELETE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_task_dependencies_org_blocker" ON "task_dependencies" ("organization_id", "depends_on_task_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_task_dependencies_org_blocker"`,
    );
    await queryRunner.query(`DROP TABLE "task_dependencies"`);

    await queryRunner.query(`DROP INDEX "public"."IDX_tasks_org_milestone"`);
    await queryRunner.query(
      `ALTER TABLE "tasks" DROP CONSTRAINT "FK_tasks_milestone"`,
    );
    await queryRunner.query(`ALTER TABLE "tasks" DROP COLUMN "milestone_id"`);

    await queryRunner.query(
      `DROP INDEX "public"."IDX_project_milestones_org_proj"`,
    );
    await queryRunner.query(`DROP TABLE "project_milestones"`);

    await queryRunner.query(
      `ALTER TABLE "projects" DROP CONSTRAINT "FK_projects_source_proposal"`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" DROP CONSTRAINT "UQ_projects_source_proposal_id"`,
    );
    await queryRunner.query(
      `ALTER TABLE "projects" DROP COLUMN "source_proposal_id"`,
    );
  }
}
