import { MigrationInterface, QueryRunner } from 'typeorm';

export class OrgSubgroupsSettingsAndMultiUseInvites1778020000000
  implements MigrationInterface
{
  name = 'OrgSubgroupsSettingsAndMultiUseInvites1778020000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    // 1. Organization-level settings
    await queryRunner.query(
      `ALTER TABLE "organizations" ADD "description" text`,
    );
    await queryRunner.query(
      `ALTER TABLE "organizations" ADD "restrict_voting_to_subgroup" boolean NOT NULL DEFAULT false`,
    );
    await queryRunner.query(
      `ALTER TABLE "organizations" ADD "default_quorum_percentage" integer NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "organizations" ADD "default_approval_threshold" integer NOT NULL DEFAULT 50`,
    );

    // 2. Multi-use & revocable invites
    await queryRunner.query(
      `ALTER TABLE "invites" ADD "max_uses" integer NOT NULL DEFAULT 1`,
    );
    await queryRunner.query(
      `ALTER TABLE "invites" ADD "uses_count" integer NOT NULL DEFAULT 0`,
    );
    await queryRunner.query(
      `ALTER TABLE "invites" ADD "revoked_at" TIMESTAMP WITH TIME ZONE`,
    );
    await queryRunner.query(
      `DROP INDEX "public"."IDX_active_invite_per_org_email"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_active_invite_per_org_email" ON "invites" ("organization_id", "email") WHERE "used_at" IS NULL AND "revoked_at" IS NULL AND "email" IS NOT NULL`,
    );

    // 3. Organization subgroups (departments / teams)
    await queryRunner.query(`
      CREATE TABLE "organization_subgroups" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "name" character varying(100) NOT NULL,
        "description" text,
        "created_by" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_organization_subgroups" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_org_subgroup_name" UNIQUE ("organization_id", "name"),
        CONSTRAINT "FK_org_subgroup_org" FOREIGN KEY ("organization_id")
          REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_org_subgroup_creator" FOREIGN KEY ("created_by")
          REFERENCES "users"("id") ON DELETE NO ACTION
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_organization_subgroups_org" ON "organization_subgroups" ("organization_id")`,
    );

    // 4. Membership ↔ Subgroup assignments
    await queryRunner.query(`
      CREATE TABLE "membership_subgroups" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "membership_id" uuid NOT NULL,
        "subgroup_id" uuid NOT NULL,
        "organization_id" uuid NOT NULL,
        "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
        CONSTRAINT "PK_membership_subgroups" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_membership_subgroup" UNIQUE ("membership_id", "subgroup_id"),
        CONSTRAINT "FK_ms_membership" FOREIGN KEY ("membership_id")
          REFERENCES "memberships"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_ms_subgroup" FOREIGN KEY ("subgroup_id")
          REFERENCES "organization_subgroups"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_ms_org" FOREIGN KEY ("organization_id")
          REFERENCES "organizations"("id") ON DELETE CASCADE
      )
    `);
    await queryRunner.query(
      `CREATE INDEX "IDX_membership_subgroups_org_sub" ON "membership_subgroups" ("organization_id", "subgroup_id")`,
    );
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(
      `DROP INDEX "public"."IDX_membership_subgroups_org_sub"`,
    );
    await queryRunner.query(`DROP TABLE "membership_subgroups"`);
    await queryRunner.query(
      `DROP INDEX "public"."IDX_organization_subgroups_org"`,
    );
    await queryRunner.query(`DROP TABLE "organization_subgroups"`);

    await queryRunner.query(
      `DROP INDEX "public"."IDX_active_invite_per_org_email"`,
    );
    await queryRunner.query(
      `CREATE UNIQUE INDEX "IDX_active_invite_per_org_email" ON "invites" ("organization_id", "email") WHERE "used_at" IS NULL`,
    );
    await queryRunner.query(`ALTER TABLE "invites" DROP COLUMN "revoked_at"`);
    await queryRunner.query(`ALTER TABLE "invites" DROP COLUMN "uses_count"`);
    await queryRunner.query(`ALTER TABLE "invites" DROP COLUMN "max_uses"`);

    await queryRunner.query(
      `ALTER TABLE "organizations" DROP COLUMN "default_approval_threshold"`,
    );
    await queryRunner.query(
      `ALTER TABLE "organizations" DROP COLUMN "default_quorum_percentage"`,
    );
    await queryRunner.query(
      `ALTER TABLE "organizations" DROP COLUMN "restrict_voting_to_subgroup"`,
    );
    await queryRunner.query(
      `ALTER TABLE "organizations" DROP COLUMN "description"`,
    );
  }
}
