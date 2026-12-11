import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateChatTables1778090000000 implements MigrationInterface {
  name = 'CreateChatTables1778090000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "chat_rooms" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "type" character varying(20) NOT NULL,
        "subgroup_id" uuid,
        "last_message_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_rooms" PRIMARY KEY ("id"),
        CONSTRAINT "CHK_chat_rooms_type_subgroup" CHECK (
          ("type" = 'group' AND "subgroup_id" IS NULL)
          OR ("type" = 'subgroup' AND "subgroup_id" IS NOT NULL)
        ),
        CONSTRAINT "FK_chat_rooms_org" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_rooms_subgroup" FOREIGN KEY ("subgroup_id") REFERENCES "organization_subgroups"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_chat_rooms_group_org"
      ON "chat_rooms" ("organization_id")
      WHERE "type" = 'group'
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_chat_rooms_subgroup"
      ON "chat_rooms" ("subgroup_id")
      WHERE "type" = 'subgroup'
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_chat_rooms_org_last_message"
      ON "chat_rooms" ("organization_id", "last_message_at" DESC NULLS LAST)
    `);

    await queryRunner.query(`
      CREATE TABLE "chat_messages" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chat_room_id" uuid NOT NULL,
        "organization_id" uuid NOT NULL,
        "sender_id" uuid NOT NULL,
        "content" text NOT NULL,
        "client_message_id" character varying(64),
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_messages" PRIMARY KEY ("id"),
        CONSTRAINT "FK_chat_messages_room" FOREIGN KEY ("chat_room_id") REFERENCES "chat_rooms"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_messages_org" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_messages_sender" FOREIGN KEY ("sender_id") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE UNIQUE INDEX "UQ_chat_messages_client_id"
      ON "chat_messages" ("chat_room_id", "sender_id", "client_message_id")
      WHERE "client_message_id" IS NOT NULL
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_chat_messages_room_created"
      ON "chat_messages" ("chat_room_id", "created_at" DESC, "id" DESC)
    `);

    await queryRunner.query(`
      CREATE TABLE "chat_read_states" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "chat_room_id" uuid NOT NULL,
        "user_id" uuid NOT NULL,
        "last_read_message_id" uuid,
        "last_read_at" timestamptz NOT NULL DEFAULT now(),
        "updated_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_chat_read_states" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_chat_read_states_room_user" UNIQUE ("chat_room_id", "user_id"),
        CONSTRAINT "FK_chat_read_states_room" FOREIGN KEY ("chat_room_id") REFERENCES "chat_rooms"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_read_states_user" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_chat_read_states_message" FOREIGN KEY ("last_read_message_id") REFERENCES "chat_messages"("id") ON DELETE SET NULL
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_chat_read_states_user"
      ON "chat_read_states" ("user_id", "chat_room_id")
    `);

    // Backfill chat rooms for existing organizations and subgroups
    await queryRunner.query(`
      INSERT INTO "chat_rooms" ("organization_id", "type", "subgroup_id")
      SELECT "id", 'group', NULL
      FROM "organizations"
      ON CONFLICT DO NOTHING
    `);

    await queryRunner.query(`
      INSERT INTO "chat_rooms" ("organization_id", "type", "subgroup_id")
      SELECT "organization_id", 'subgroup', "id"
      FROM "organization_subgroups"
      ON CONFLICT DO NOTHING
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_chat_read_states_user"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_read_states"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_chat_messages_room_created"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_chat_messages_client_id"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_messages"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_chat_rooms_org_last_message"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_chat_rooms_subgroup"`);
    await queryRunner.query(`DROP INDEX IF EXISTS "UQ_chat_rooms_group_org"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "chat_rooms"`);
  }
}
