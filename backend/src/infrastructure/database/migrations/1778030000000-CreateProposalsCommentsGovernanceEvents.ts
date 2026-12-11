import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProposalsCommentsGovernanceEvents1778030000000
  implements MigrationInterface
{
  name = 'CreateProposalsCommentsGovernanceEvents1778030000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Proposals
    await queryRunner.query(`
      CREATE TABLE "proposals" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "subgroup_id" uuid,
        "creator_id" uuid NOT NULL,
        "title" character varying(255) NOT NULL,
        "description" text NOT NULL,
        "problem_statement" text,
        "expected_benefits" text,
        "priority_level" character varying(20) NOT NULL DEFAULT 'medium',
        "estimated_cost" character varying(120),
        "estimated_impact" character varying(255),
        "stage" character varying(30) NOT NULL DEFAULT 'submitted',
        "voting_starts_at" TIMESTAMP WITH TIME ZONE,
        "voting_ends_at" TIMESTAMP WITH TIME ZONE,
        "quorum_percentage" integer,
        "approval_threshold" integer,
        "decision_notes" text,
        "decided_by" uuid,
        "decided_at" TIMESTAMP WITH TIME ZONE,
        "ai_summary" text,
        "ai_category" character varying(80),
        "ai_status" character varying(20) NOT NULL DEFAULT 'pending',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_proposals" PRIMARY KEY ("id"),
        CONSTRAINT "FK_proposals_org" FOREIGN KEY ("organization_id")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_proposals_subgroup" FOREIGN KEY ("subgroup_id")
          REFERENCES "organization_subgroups"("id") ON DELETE SET NULL,
        CONSTRAINT "FK_proposals_creator" FOREIGN KEY ("creator_id")
          REFERENCES "users"("id") ON DELETE NO ACTION,
        CONSTRAINT "FK_proposals_decider" FOREIGN KEY ("decided_by")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_proposals_org_stage_created" ON "proposals" ("organization_id", "stage", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_proposals_org_creator_created" ON "proposals" ("organization_id", "creator_id", "created_at")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_proposals_org_subgroup" ON "proposals" ("organization_id", "subgroup_id")`,
    );
    await queryRunner.query(
      `CREATE INDEX "IDX_proposals_active_voting_ends" ON "proposals" ("voting_ends_at") WHERE "stage" = 'voting' AND "deleted_at" IS NULL`,
    );

    // 2. Proposal comments
    await queryRunner.query(`
      CREATE TABLE "proposal_comments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "proposal_id" uuid NOT NULL,
        "author_id" uuid NOT NULL,
        "content" text NOT NULL,
        "sentiment" character varying(20) NOT NULL DEFAULT 'pending',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "deleted_at" TIMESTAMP WITH TIME ZONE,
        CONSTRAINT "PK_proposal_comments" PRIMARY KEY ("id"),
        CONSTRAINT "FK_proposal_comments_org" FOREIGN KEY ("organization_id")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_proposal_comments_proposal" FOREIGN KEY ("proposal_id")
          REFERENCES "proposals"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_proposal_comments_author" FOREIGN KEY ("author_id")
          REFERENCES "users"("id") ON DELETE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_proposal_comments_org_proposal_created" ON "proposal_comments" ("organization_id", "proposal_id", "created_at")`,
    );

    // 3. Governance audit events
    await queryRunner.query(`
      CREATE TABLE "governance_events" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "proposal_id" uuid NOT NULL,
        "actor_id" uuid,
        "event_type" character varying(50) NOT NULL,
        "metadata" jsonb NOT NULL DEFAULT '{}',
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_governance_events" PRIMARY KEY ("id"),
        CONSTRAINT "FK_governance_events_org" FOREIGN KEY ("organization_id")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_governance_events_proposal" FOREIGN KEY ("proposal_id")
          REFERENCES "proposals"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_governance_events_actor" FOREIGN KEY ("actor_id")
          REFERENCES "users"("id") ON DELETE SET NULL
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_governance_events_org_proposal_created" ON "governance_events" ("organization_id", "proposal_id", "created_at")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_governance_events_org_proposal_created"`,
    );
    await queryRunner.query(`DROP TABLE "governance_events"`);

    await queryRunner.query(
      `DROP INDEX "public"."IDX_proposal_comments_org_proposal_created"`,
    );
    await queryRunner.query(`DROP TABLE "proposal_comments"`);

    await queryRunner.query(
      `DROP INDEX "public"."IDX_proposals_active_voting_ends"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_proposals_org_subgroup"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_proposals_org_creator_created"`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_proposals_org_stage_created"`,
    );
    await queryRunner.query(`DROP TABLE "proposals"`);
  }
}
