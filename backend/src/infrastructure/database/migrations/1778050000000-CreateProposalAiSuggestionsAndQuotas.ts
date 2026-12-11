import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProposalAiSuggestionsAndQuotas1778050000000
  implements MigrationInterface
{
  name = 'CreateProposalAiSuggestionsAndQuotas1778050000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. AI Suggestions & Digests table
    await queryRunner.query(`
      CREATE TABLE "proposal_ai_suggestions" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "proposal_id" uuid NOT NULL,
        "suggestion_type" character varying(40) NOT NULL,
        "payload" jsonb NOT NULL,
        "model" character varying(60) NOT NULL,
        "prompt_tokens" integer NOT NULL DEFAULT 0,
        "completion_tokens" integer NOT NULL DEFAULT 0,
        "status" character varying(20) NOT NULL DEFAULT 'pending_review',
        "confirmed_by" uuid,
        "confirmed_at" TIMESTAMP WITH TIME ZONE,
        "created_project_id" uuid,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_proposal_ai_suggestions" PRIMARY KEY ("id"),
        CONSTRAINT "FK_proposal_ai_suggestions_org" FOREIGN KEY ("organization_id")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_proposal_ai_suggestions_proposal" FOREIGN KEY ("proposal_id")
          REFERENCES "proposals"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_proposal_ai_suggestions_confirmer" FOREIGN KEY ("confirmed_by")
          REFERENCES "users"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_proposal_ai_suggestions_project" FOREIGN KEY ("created_project_id")
          REFERENCES "projects"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_proposal_ai_suggestions_lookup" ON "proposal_ai_suggestions" ("organization_id", "proposal_id", "suggestion_type", "status")`,
    );

    // 2. Plan & Usage AI Quotas
    await queryRunner.query(
      `ALTER TABLE "plans" ADD "max_ai_jobs_monthly" integer NOT NULL DEFAULT 25`,
    );
    await queryRunner.query(
      `ALTER TABLE "organization_usage" ADD "ai_jobs_monthly_count" integer NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "organization_usage" ADD "usage_period_start" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT date_trunc('month', now())`,
    );

    await queryRunner.query(`
      UPDATE "plans"
      SET "max_ai_jobs_monthly" = CASE "id"
          WHEN 'free' THEN 25
          WHEN 'pro' THEN 250
          WHEN 'enterprise' THEN 2500
          ELSE 25
        END,
        "features" = COALESCE("features", '{}'::jsonb) || '{"ai_analysis": true}'::jsonb
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `ALTER TABLE "organization_usage" DROP COLUMN "usage_period_start"`,
    );
    await queryRunner.query(
      `ALTER TABLE "organization_usage" DROP COLUMN "ai_jobs_monthly_count"`,
    );
    await queryRunner.query(
      `ALTER TABLE "plans" DROP COLUMN "max_ai_jobs_monthly"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_proposal_ai_suggestions_lookup"`,
    );
    await queryRunner.query(`DROP TABLE "proposal_ai_suggestions"`);
  }
}
