import { MigrationInterface, QueryRunner } from 'typeorm';

/** A conversation or complaint belongs to a customer, and goes when the customer does. */
export class LinkAssistantTablesToUsers1703000000006 implements MigrationInterface {
  async up(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['chat_threads', 'escalations']) {
      await queryRunner.query(
        `ALTER TABLE "${table}" ADD CONSTRAINT "FK_${table}_user_id" ` +
          'FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE',
      );
    }
  }

  async down(queryRunner: QueryRunner): Promise<void> {
    for (const table of ['chat_threads', 'escalations']) {
      await queryRunner.query(`ALTER TABLE "${table}" DROP CONSTRAINT "FK_${table}_user_id"`);
    }
  }
}
