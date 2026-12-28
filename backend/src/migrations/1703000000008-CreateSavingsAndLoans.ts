import { MigrationInterface, QueryRunner } from 'typeorm';

export class CreateSavingsAndLoans1703000000008 implements MigrationInterface {
  public async up(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`
      CREATE TABLE savings_products (
        code varchar(20) PRIMARY KEY,
        name varchar(60) NOT NULL,
        description varchar(300) NOT NULL,
        lock_type varchar(20) NOT NULL,
        annual_rate_bps int NOT NULL,
        min_amount int NOT NULL,
        break_fee_bps int NOT NULL DEFAULT 0,
        notice_hours int NOT NULL DEFAULT 0,
        term_days int[] NOT NULL DEFAULT '{}'
      )`);
    await queryRunner.query(`
      CREATE TABLE savings_plans (
        id SERIAL PRIMARY KEY,
        user_id int NOT NULL,
        product_code varchar(20) NOT NULL,
        name varchar(60) NOT NULL,
        balance bigint NOT NULL DEFAULT 0 CHECK (balance >= 0),
        interest bigint NOT NULL DEFAULT 0,
        accrued_at timestamptz NOT NULL,
        target_amount bigint,
        target_date timestamptz,
        matures_at timestamptz,
        withdrawal_amount bigint,
        withdrawal_available_at timestamptz,
        status varchar(10) NOT NULL DEFAULT 'active',
        created_at timestamptz NOT NULL DEFAULT now(),
        closed_at timestamptz,
        CONSTRAINT "FK_savings_plans_user_id" FOREIGN KEY (user_id) REFERENCES users(id),
        CONSTRAINT "FK_savings_plans_product" FOREIGN KEY (product_code) REFERENCES savings_products(code)
      )`);
    await queryRunner.query(`CREATE INDEX idx_savings_plans_user ON savings_plans (user_id)`);
    await queryRunner.query(`
      CREATE TABLE loan_products (
        code varchar(20) PRIMARY KEY,
        name varchar(60) NOT NULL,
        description varchar(300) NOT NULL,
        lock_type varchar(20) NOT NULL,
        monthly_rate_bps int NOT NULL,
        term_days int NOT NULL,
        min_amount bigint NOT NULL,
        max_amount bigint NOT NULL,
        collateral varchar(20),
        collateral_bps int NOT NULL DEFAULT 0,
        cooldown_days int NOT NULL DEFAULT 0
      )`);
    await queryRunner.query(`
      CREATE TABLE loans (
        id SERIAL PRIMARY KEY,
        user_id int NOT NULL,
        product_code varchar(20) NOT NULL,
        principal bigint NOT NULL,
        principal_due bigint NOT NULL CHECK (principal_due >= 0),
        interest_due bigint NOT NULL DEFAULT 0,
        accrued_at timestamptz NOT NULL,
        due_at timestamptz NOT NULL,
        collateral_plan_id int,
        status varchar(10) NOT NULL DEFAULT 'active',
        created_at timestamptz NOT NULL DEFAULT now(),
        repaid_at timestamptz,
        CONSTRAINT "FK_loans_user_id" FOREIGN KEY (user_id) REFERENCES users(id),
        CONSTRAINT "FK_loans_product" FOREIGN KEY (product_code) REFERENCES loan_products(code),
        CONSTRAINT "FK_loans_collateral_plan" FOREIGN KEY (collateral_plan_id) REFERENCES savings_plans(id)
      )`);
    await queryRunner.query(`CREATE INDEX idx_loans_user ON loans (user_id)`);
    await queryRunner.query(`CREATE UNIQUE INDEX uq_loans_one_active ON loans (user_id) WHERE status = 'active'`);
  }

  public async down(queryRunner: QueryRunner): Promise<void> {
    await queryRunner.query(`DROP TABLE loans, loan_products, savings_plans, savings_products`);
  }
}
