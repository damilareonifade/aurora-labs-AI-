import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { LoanEntity } from '../loans/entities/loan.entity';
import { lockWallet, postToWallet } from '../wallet/ledger';
import { CreatePlanDto, SaveDto, WithdrawDto } from './dto';
import { SavingsPlanEntity } from './entities/savings-plan.entity';
import { SavingsProductEntity } from './entities/savings-product.entity';
import { interestNow, lockState } from './rules';

const MIN_TARGET_DAYS = 7;

@Injectable()
export class SavingsService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  products() {
    return this.dataSource.getRepository(SavingsProductEntity).find({ order: { annualRateBps: 'ASC' } });
  }

  async plans(userId: number) {
    const db = this.dataSource.manager;
    const plans = await db.find(SavingsPlanEntity, {
      where: { userId }, relations: { product: true }, order: { status: 'ASC', id: 'DESC' },
    });
    const held = await this.heldPlanIds(db, userId);
    const now = new Date();
    return plans.map((plan) => this.view(plan, plan.product!, now, held.has(plan.id)));
  }

  async create(userId: number, dto: CreatePlanDto) {
    const now = new Date();
    const kobo = dto.amount * 100;
    const id = await this.dataSource.transaction(async (db) => {
      const product = await db.findOneBy(SavingsProductEntity, { code: dto.product });
      if (!product) throw new NotFoundException('That savings package is not available');
      if (kobo < product.minAmount) {
        throw new BadRequestException(`${product.name} starts from ₦${product.minAmount / 100}`);
      }

      const plan = db.create(SavingsPlanEntity, {
        userId, productCode: product.code, name: dto.name?.trim() || product.name,
        balance: kobo, interest: 0, accruedAt: now, status: 'active',
      });
      if (product.lockType === 'goal') {
        if (!dto.targetAmount || !dto.targetDate) throw new BadRequestException('A goal amount and date are required');
        if (dto.targetAmount <= dto.amount) throw new BadRequestException('The goal must be more than your first deposit');
        if (dto.targetDate.getTime() < now.getTime() + (MIN_TARGET_DAYS - 1) * 86_400_000) {
          throw new BadRequestException(`The goal date must be at least ${MIN_TARGET_DAYS} days away`);
        }
        plan.targetAmount = dto.targetAmount * 100;
        plan.targetDate = dto.targetDate;
      }
      if (product.lockType === 'term') {
        if (!dto.termDays || !product.termDays.includes(dto.termDays)) {
          throw new BadRequestException(`Choose a term of ${product.termDays.join(', ')} days`);
        }
        plan.maturesAt = new Date(now.getTime() + dto.termDays * 86_400_000);
      }

      const wallet = await lockWallet(db, userId);
      await postToWallet(db, wallet, -kobo, `Savings: ${plan.name}`, 'SAV');
      return (await db.save(plan)).id;
    });
    return this.one(userId, id);
  }

  async deposit(userId: number, planId: number, dto: SaveDto) {
    await this.change(userId, planId, async ({ db, wallet, plan, product, state, now }) => {
      if (!state.canDeposit) throw new BadRequestException('This plan does not take top-ups');
      const kobo = dto.amount * 100;
      await postToWallet(db, wallet, -kobo, `Savings: ${plan.name}`, 'SAV');
      this.accrue(plan, product, now);
      plan.balance = Number(plan.balance) + kobo;
    });
    return this.one(userId, planId);
  }

  async withdraw(userId: number, planId: number, dto: WithdrawDto) {
    await this.change(userId, planId, async ({ db, wallet, plan, product, state, now, held }) => {
      const balance = Number(plan.balance);
      const asked = dto.amount === undefined ? undefined : Math.round(dto.amount * 100);
      if (asked !== undefined && asked > balance) throw new BadRequestException('That is more than this plan holds');
      if (held) throw new BadRequestException(state.message);

      let take = balance; // goal and term plans are withdrawn whole
      let fee = 0;
      let keepInterest = true;

      if (product.lockType === 'notice') {
        if (!state.withdrawal) {
          // The first request only starts the clock.
          plan.withdrawalAmount = asked ?? balance;
          plan.withdrawalAvailableAt = new Date(now.getTime() + product.noticeHours * 3_600_000);
          return;
        }
        if (!state.withdrawal.ready) throw new BadRequestException(state.message);
        take = state.withdrawal.amount;
      } else if (state.locked) {
        if (!state.canBreak || !dto.breakEarly) throw new BadRequestException(state.message);
        fee = Math.floor((balance * product.breakFeeBps) / 10_000);
        keepInterest = false;
      } else if (product.lockType === 'none') {
        take = asked ?? balance;
      }

      if (product.lockType !== 'none' && product.lockType !== 'notice' && asked !== undefined && asked !== balance) {
        throw new BadRequestException('This plan can only be withdrawn in full');
      }

      this.accrue(plan, product, now);
      plan.balance = balance - take;
      plan.withdrawalAmount = null;
      plan.withdrawalAvailableAt = null;
      await postToWallet(db, wallet, take - fee, `Savings withdrawal: ${plan.name}`, 'SAV');

      // Interest is paid when the plan is emptied, and lost if it was broken early.
      if (plan.balance === 0) {
        const interest = Number(plan.interest);
        if (keepInterest && interest > 0) {
          await postToWallet(db, wallet, interest, `Savings interest: ${plan.name}`, 'SAV');
        }
        plan.interest = 0;
        plan.status = 'closed';
        plan.closedAt = now;
      }
    });
    return this.one(userId, planId);
  }

  async cancelWithdrawal(userId: number, planId: number) {
    await this.change(userId, planId, async ({ plan }) => {
      if (!plan.withdrawalAmount) throw new BadRequestException('There is no withdrawal waiting');
      plan.withdrawalAmount = null;
      plan.withdrawalAvailableAt = null;
    });
    return this.one(userId, planId);
  }

  /** Runs a change to one of the customer's own plans, with their wallet locked. */
  private async change(
    userId: number,
    planId: number,
    apply: (context: {
      db: EntityManager; wallet: Awaited<ReturnType<typeof lockWallet>>; plan: SavingsPlanEntity;
      product: SavingsProductEntity; state: ReturnType<typeof lockState>; held: boolean; now: Date;
    }) => Promise<void>,
  ): Promise<void> {
    await this.dataSource.transaction(async (db) => {
      const wallet = await lockWallet(db, userId);
      const plan = await db.findOneBy(SavingsPlanEntity, { id: planId, userId });
      if (!plan) throw new NotFoundException('Savings plan not found');
      if (plan.status === 'closed') throw new BadRequestException('This plan is closed');
      const product = await db.findOneByOrFail(SavingsProductEntity, { code: plan.productCode });
      const held = (await this.heldPlanIds(db, userId)).has(plan.id);
      const now = new Date();
      await apply({ db, wallet, plan, product, held, now, state: lockState(plan, product, now, held) });
      await db.save(plan);
    });
  }

  private accrue(plan: SavingsPlanEntity, product: SavingsProductEntity, now: Date): void {
    plan.interest = interestNow(plan, product, now);
    plan.accruedAt = now;
  }

  private async heldPlanIds(db: EntityManager, userId: number): Promise<Set<number>> {
    const loans = await db.findBy(LoanEntity, { userId, status: 'active' });
    return new Set(loans.map((l) => l.collateralPlanId).filter(Boolean) as number[]);
  }

  private async one(userId: number, planId: number) {
    return (await this.plans(userId)).find((p) => p.id === planId)!;
  }

  private view(plan: SavingsPlanEntity, product: SavingsProductEntity, now: Date, held: boolean) {
    const state = lockState(plan, product, now, held);
    return {
      id: plan.id,
      product: product.code,
      productName: product.name,
      name: plan.name,
      status: plan.status,
      balance: Number(plan.balance), // all amounts are kobo
      interest: plan.status === 'closed' ? 0 : interestNow(plan, product, now),
      annualRateBps: product.annualRateBps,
      targetAmount: plan.targetAmount === null ? null : Number(plan.targetAmount),
      targetDate: plan.targetDate,
      maturesAt: plan.maturesAt,
      createdAt: plan.createdAt,
      ...state,
    };
  }
}
