import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAttachmentsAndBillingInvoices1778080000000
  implements MigrationInterface
{
  name = 'CreateAttachmentsAndBillingInvoices1778080000000';

  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE "billing_invoices" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "stripe_invoice_id" character varying(120) NOT NULL,
        "stripe_subscription_id" character varying(120),
        "amount_due" integer NOT NULL DEFAULT 0,
        "amount_paid" integer NOT NULL DEFAULT 0,
        "currency" character varying(16) NOT NULL DEFAULT 'usd',
        "status" character varying(32) NOT NULL,
        "hosted_invoice_url" text,
        "invoice_pdf" text,
        "period_start" timestamptz,
        "period_end" timestamptz,
        "paid_at" timestamptz,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        CONSTRAINT "PK_billing_invoices" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_billing_invoices_stripe_invoice_id" UNIQUE ("stripe_invoice_id"),
        CONSTRAINT "FK_billing_invoices_org" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_billing_invoices_org_created"
      ON "billing_invoices" ("organization_id", "created_at" DESC)
    `);

    await queryRunner.query(`
      CREATE TABLE "attachments" (
        "id" uuid NOT NULL DEFAULT uuid_generate_v4(),
        "organization_id" uuid NOT NULL,
        "entity_type" character varying(20) NOT NULL,
        "entity_id" uuid NOT NULL,
        "uploaded_by" uuid NOT NULL,
        "original_name" character varying(255) NOT NULL,
        "mime_type" character varying(120) NOT NULL,
        "size_bytes" integer NOT NULL,
        "storage_key" character varying(500) NOT NULL,
        "created_at" timestamptz NOT NULL DEFAULT now(),
        "deleted_at" timestamptz,
        CONSTRAINT "PK_attachments" PRIMARY KEY ("id"),
        CONSTRAINT "UQ_attachments_storage_key" UNIQUE ("storage_key"),
        CONSTRAINT "CHK_attachments_entity_type" CHECK ("entity_type" IN ('proposal', 'task')),
        CONSTRAINT "FK_attachments_org" FOREIGN KEY ("organization_id") REFERENCES "organizations"("id") ON DELETE CASCADE,
        CONSTRAINT "FK_attachments_uploader" FOREIGN KEY ("uploaded_by") REFERENCES "users"("id") ON DELETE CASCADE
      )
    `);

    await queryRunner.query(`
      CREATE INDEX "IDX_attachments_org_entity"
      ON "attachments" ("organization_id", "entity_type", "entity_id", "created_at" DESC)
      WHERE "deleted_at" IS NULL
    `);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP INDEX IF EXISTS "IDX_attachments_org_entity"`);
    await queryRunner.query(`DROP TABLE IF EXISTS "attachments"`);
    await queryRunner.query(
      `DROP INDEX IF EXISTS "IDX_billing_invoices_org_created"`,
    );
    await queryRunner.query(`DROP TABLE IF EXISTS "billing_invoices"`);
  }
}
