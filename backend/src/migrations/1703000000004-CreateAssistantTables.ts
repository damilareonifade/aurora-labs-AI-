import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateAssistantTables1703000000004 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."chat_messages_role_enum" AS ENUM('user', 'assistant')`);
    await queryRunner.query(`CREATE TABLE "chat_threads" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" integer NOT NULL, "title" character varying(80) NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), "updated_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_973a81c0adb9b18a5ea3ef95bf8" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE TABLE "chat_messages" ("id" SERIAL NOT NULL, "thread_id" uuid NOT NULL, "role" "public"."chat_messages_role_enum" NOT NULL, "content" text NOT NULL, "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_40c55ee0e571e268b0d3cd37d10" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE TABLE "escalations" ("id" uuid NOT NULL DEFAULT gen_random_uuid(), "user_id" integer NOT NULL, "category" character varying(30) NOT NULL DEFAULT 'other', "transaction_reference" character varying(100) NOT NULL DEFAULT '', "status" character varying(20) NOT NULL DEFAULT 'open', "question" text NOT NULL, "contact" character varying(200) NOT NULL DEFAULT '', "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "PK_652a394609addaa4b0f2b3032a1" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "idx_chat_threads_owner" ON "chat_threads" ("user_id", "updated_at")`);
    await queryRunner.query(`CREATE INDEX "idx_chat_messages_thread" ON "chat_messages" ("thread_id", "id")`);
    await queryRunner.query(`CREATE INDEX "idx_escalations_user" ON "escalations" ("user_id", "created_at")`);
    await queryRunner.query(`ALTER TABLE "chat_messages" ADD CONSTRAINT "FK_chat_messages_thread_id" FOREIGN KEY ("thread_id") REFERENCES "chat_threads"("id") ON DELETE CASCADE ON UPDATE NO ACTION`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "chat_messages"');
    await queryRunner.query('DROP TABLE IF EXISTS "chat_threads"');
    await queryRunner.query('DROP TABLE IF EXISTS "escalations"');
    await queryRunner.query('DROP TYPE IF EXISTS "chat_messages_role_enum"');
  }
}
