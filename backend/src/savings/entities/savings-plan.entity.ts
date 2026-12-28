import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { UserEntity } from '../../users/entities/user.entity';
import { SavingsCode } from '../products';
import { SavingsProductEntity } from './savings-product.entity';

@Index('idx_savings_plans_user', ['userId'])
@Entity('savings_plans')
@Check('savings_plans_balance_check', 'balance >= 0')
export class SavingsPlanEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id' })
  userId: number;

  @Column({ name: 'product_code', type: 'varchar', length: 20 })
  productCode: SavingsCode;

  @Column({ type: 'varchar', length: 60 })
  name: string;

  @Column({ type: 'bigint', default: 0 })
  balance: number; // kobo

  /** Interest earned up to accruedAt and not yet paid out. */
  @Column({ type: 'bigint', default: 0 })
  interest: number;

  @Column({ name: 'accrued_at', type: 'timestamptz' })
  accruedAt: Date;

  @Column({ name: 'target_amount', type: 'bigint', nullable: true })
  targetAmount: number | null;

  @Column({ name: 'target_date', type: 'timestamptz', nullable: true })
  targetDate: Date | null;

  @Column({ name: 'matures_at', type: 'timestamptz', nullable: true })
  maturesAt: Date | null;

  @Column({ name: 'withdrawal_amount', type: 'bigint', nullable: true })
  withdrawalAmount: number | null;

  @Column({ name: 'withdrawal_available_at', type: 'timestamptz', nullable: true })
  withdrawalAvailableAt: Date | null;

  @Column({ type: 'varchar', length: 10, default: 'active' })
  status: 'active' | 'closed';

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'closed_at', type: 'timestamptz', nullable: true })
  closedAt: Date | null;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_savings_plans_user_id' })
  user?: UserEntity;

  @ManyToOne(() => SavingsProductEntity)
  @JoinColumn({ name: 'product_code', foreignKeyConstraintName: 'FK_savings_plans_product' })
  product?: SavingsProductEntity;
}
