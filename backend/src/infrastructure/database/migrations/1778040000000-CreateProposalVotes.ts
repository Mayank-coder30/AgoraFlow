import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateProposalVotes1778040000000 implements MigrationInterface {
  name = 'CreateProposalVotes1778040000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "proposal_votes" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "proposal_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "vote_type" character varying(16) NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_proposal_votes" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_proposal_vote_user" UNIQUE ("proposal_id", "user_id"),
        CONSTRAINT "CHK_proposal_vote_type" CHECK ("vote_type" IN ('yes', 'no', 'abstain')),
        CONSTRAINT "FK_proposal_votes_org" FOREIGN KEY ("organization_id")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_proposal_votes_proposal" FOREIGN KEY ("proposal_id")
          REFERENCES "proposals"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_proposal_votes_user" FOREIGN KEY ("user_id")
          REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(
      `CREATE INDEX "IDX_proposal_votes_org_prop_type" ON "proposal_votes" ("organization_id", "proposal_id", "vote_type")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_proposal_votes_org_prop_type"`,
    );
    await queryRunner.query(`DROP TABLE "proposal_votes"`);
  }
}
