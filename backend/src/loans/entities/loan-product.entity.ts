import { Column, Entity, PrimaryColumn } from 'typeorm';
import { SavingsCode } from '../../savings/products';
import { LoanCode, LoanLock } from '../products';

@Entity('loan_products')
export class LoanProductEntity {
  @PrimaryColumn({ type: 'varchar', length: 20 })
  code: LoanCode;

  @Column({ type: 'varchar', length: 60 })
  name: string;

  @Column({ type: 'varchar', length: 300 })
  description: string;

  @Column({ name: 'lock_type', type: 'varchar', length: 20 })
  lockType: LoanLock;

  @Column({ name: 'monthly_rate_bps', type: 'int' })
  monthlyRateBps: number;

  @Column({ name: 'term_days', type: 'int' })
  termDays: number;

  @Column({ name: 'min_amount', type: 'bigint' })
  minAmount: number; // kobo

  @Column({ name: 'max_amount', type: 'bigint' })
  maxAmount: number;

  /** The savings package that secures this loan, if any. */
  @Column({ type: 'varchar', length: 20, nullable: true })
  collateral: SavingsCode | null;

  @Column({ name: 'collateral_bps', type: 'int', default: 0 })
  collateralBps: number;

  @Column({ name: 'cooldown_days', type: 'int', default: 0 })
  cooldownDays: number;
}
