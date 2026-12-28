import { Check, Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { SavingsPlanEntity } from '../../savings/entities/savings-plan.entity';
import { UserEntity } from '../../users/entities/user.entity';
import { LoanCode } from '../products';
import { LoanProductEntity } from './loan-product.entity';

@Index('idx_loans_user', ['userId'])
// One unrepaid loan per customer, enforced by the database as well as the service.
@Index('uq_loans_one_active', ['userId'], { unique: true, where: `status = 'active'` })
@Entity('loans')
@Check('loans_principal_due_check', 'principal_due >= 0')
export class LoanEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'user_id' })
  userId: number;

  @Column({ name: 'product_code', type: 'varchar', length: 20 })
  productCode: LoanCode;

  @Column({ type: 'bigint' })
  principal: number; // borrowed, kobo

  @Column({ name: 'principal_due', type: 'bigint' })
  principalDue: number;

  @Column({ name: 'interest_due', type: 'bigint', default: 0 })
  interestDue: number;

  @Column({ name: 'accrued_at', type: 'timestamptz' })
  accruedAt: Date;

  @Column({ name: 'due_at', type: 'timestamptz' })
  dueAt: Date;

  @Column({ name: 'collateral_plan_id', type: 'int', nullable: true })
  collateralPlanId: number | null;

  @Column({ type: 'varchar', length: 10, default: 'active' })
  status: 'active' | 'repaid';

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @Column({ name: 'repaid_at', type: 'timestamptz', nullable: true })
  repaidAt: Date | null;

  @ManyToOne(() => UserEntity)
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_loans_user_id' })
  user?: UserEntity;

  @ManyToOne(() => LoanProductEntity)
  @JoinColumn({ name: 'product_code', foreignKeyConstraintName: 'FK_loans_product' })
  product?: LoanProductEntity;

  @ManyToOne(() => SavingsPlanEntity)
  @JoinColumn({ name: 'collateral_plan_id', foreignKeyConstraintName: 'FK_loans_collateral_plan' })
  collateralPlan?: SavingsPlanEntity;
}
