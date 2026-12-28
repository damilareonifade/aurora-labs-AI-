import { MigrationInterface, QueryRunner } from 'typeorm';

/** Links a complaint to the conversation it came from, and records what staff do about it. */
export class TrackComplaints1703000000007 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('ALTER TABLE "escalations" ADD "thread_id" uuid');
    await queryRunner.query(
      'ALTER TABLE "escalations" ADD CONSTRAINT "FK_escalations_thread_id" ' +
        'FOREIGN KEY ("thread_id") REFERENCES "chat_threads"("id") ON DELETE SET NULL',
    );
    await queryRunner.query(`CREATE TABLE "escalation_updates" (
      "id" SERIAL NOT NULL,
      "escalation_id" uuid NOT NULL,
      "status" character varying(20) NOT NULL,
      "note" text NOT NULL,
      "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(),
      CONSTRAINT "PK_escalation_updates" PRIMARY KEY ("id"),
      CONSTRAINT "FK_escalation_updates_escalation_id" FOREIGN KEY ("escalation_id")
        REFERENCES "escalations"("id") ON DELETE CASCADE)`);
    await queryRunner.query(
      'CREATE INDEX "idx_escalation_updates_escalation" ON "escalation_updates" ("escalation_id", "id")',
    );
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "escalation_updates"');
    await queryRunner.query('ALTER TABLE "escalations" DROP CONSTRAINT "FK_escalations_thread_id"');
    await queryRunner.query('ALTER TABLE "escalations" DROP COLUMN "thread_id"');
  }
}
