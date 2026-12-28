import { MigrationInterface, QueryRunner } from 'typeorm';

/**
 * The knowledge base. It has no TypeORM entities: the vector and tsvector columns are
 * only ever touched by the SQL in knowledge.store.ts.
 */
export class CreateKnowledgeTables1703000000005 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    // Fixed once the table exists. Changing it needs a new migration and a re-seed.
    const dimension = Number(process.env.EMBEDDING_DIMENSION) || 512;
    await queryRunner.query('CREATE EXTENSION IF NOT EXISTS vector');
    await queryRunner.query(`CREATE TABLE "documents" (
      "id" uuid PRIMARY KEY DEFAULT gen_random_uuid(),
      "title" varchar(200) NOT NULL,
      "source" varchar(200) NOT NULL,
      "created_at" timestamptz NOT NULL DEFAULT now())`);
    await queryRunner.query(`CREATE TABLE "chunks" (
      "id" serial PRIMARY KEY,
      "document_id" uuid NOT NULL REFERENCES "documents"("id") ON DELETE CASCADE,
      "content" text NOT NULL,
      "embedding" vector(${dimension}) NOT NULL,
      "embedding_model" varchar(100) NOT NULL,
      "tsv" tsvector GENERATED ALWAYS AS (to_tsvector('english', content)) STORED)`);
    await queryRunner.query('CREATE INDEX "idx_chunks_document" ON "chunks" ("document_id")');
    await queryRunner.query('CREATE INDEX "idx_chunks_tsv" ON "chunks" USING gin ("tsv")');
    await queryRunner.query('CREATE INDEX "idx_chunks_embedding" ON "chunks" USING hnsw ("embedding" vector_cosine_ops)');
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query('DROP TABLE IF EXISTS "chunks"');
    await queryRunner.query('DROP TABLE IF EXISTS "documents"');
  }
}
