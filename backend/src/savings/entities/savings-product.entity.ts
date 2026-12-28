import { Column, Entity, PrimaryColumn } from 'typeorm';
import { LockType, SavingsCode } from '../products';

@Entity('savings_products')
export class SavingsProductEntity {
  @PrimaryColumn({ type: 'varchar', length: 20 })
  code: SavingsCode;

  @Column({ type: 'varchar', length: 60 })
  name: string;

  @Column({ type: 'varchar', length: 300 })
  description: string;

  @Column({ name: 'lock_type', type: 'varchar', length: 20 })
  lockType: LockType;

  @Column({ name: 'annual_rate_bps', type: 'int' })
  annualRateBps: number;

  @Column({ name: 'min_amount', type: 'int' })
  minAmount: number; // kobo

  @Column({ name: 'break_fee_bps', type: 'int', default: 0 })
  breakFeeBps: number;

  @Column({ name: 'notice_hours', type: 'int', default: 0 })
  noticeHours: number;

  @Column({ name: 'term_days', type: 'int', array: true, default: '{}' })
  termDays: number[];
}
