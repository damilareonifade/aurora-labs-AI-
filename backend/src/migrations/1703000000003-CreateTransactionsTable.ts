import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateTransactionsTable1703000000003 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`CREATE TYPE "public"."transactions_type_enum" AS ENUM('credit', 'debit')`);
    await queryRunner.query(`CREATE TABLE "transactions" ("id" SERIAL NOT NULL, "wallet_id" integer NOT NULL, "reference" character varying(100) NOT NULL, "type" "public"."transactions_type_enum" NOT NULL, "amount" bigint NOT NULL, "balance_after" bigint NOT NULL, "description" character varying(200), "counterparty_account" character varying(10), "created_at" TIMESTAMP WITH TIME ZONE NOT NULL DEFAULT now(), CONSTRAINT "UQ_dd85cc865e0c3d5d4be095d3f3f" UNIQUE ("reference"), CONSTRAINT "PK_a219afd8dd77ed80f5a862f1db9" PRIMARY KEY ("id"))`);
    await queryRunner.query(`CREATE INDEX "idx_transactions_wallet_created" ON "transactions" ("wallet_id", "created_at")`);
    await queryRunner.query(`ALTER TABLE "transactions" ADD CONSTRAINT "FK_0b171330be0cb621f8d73b87a9e" FOREIGN KEY ("wallet_id") REFERENCES "wallets"("id") ON DELETE NO ACTION ON UPDATE NO ACTION`);
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "transactions"');
    await queryRunner.query('DROP TYPE IF EXISTS "transactions_type_enum"');
  }
}
