import { BadRequestException, Injectable, NotFoundException } from '@nestjs/common';
import { InjectDataSource } from '@nestjs/typeorm';
import { DataSource, EntityManager } from 'typeorm';
import { SavingsPlanEntity } from '../savings/entities/savings-plan.entity';
import { TransactionEntity } from '../transactions/entities/transaction.entity';
import { lockWallet, postToWallet } from '../wallet/ledger';
import { BorrowDto, RepayDto } from './dto';
import { LoanProductEntity } from './entities/loan-product.entity';
import { LoanEntity } from './entities/loan.entity';
import { interestOwed, minimumPayment, upfrontInterest } from './rules';

/** Unsecured loans are capped at this share of the money received in the window. */
const INCOME_SHARE = 0.5;
const INCOME_DAYS = 90;

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString('en-NG', { maximumFractionDigits: 2 })}`;

export interface Offer {
  limit: number; // kobo; 0 when not eligible
  reason: string; // why not, or what the limit is based on
  collateralPlanId: number | null;
}

@Injectable()
export class LoansService {
  constructor(@InjectDataSource() private readonly dataSource: DataSource) {}

  /** The packages, each with what this customer could borrow right now. */
  async products(userId: number) {
    const db = this.dataSource.manager;
    const products = await db.find(LoanProductEntity, { order: { monthlyRateBps: 'ASC' } });
    const result = [];
    for (const product of products) {
      const { limit, reason } = await this.offer(db, userId, product);
      result.push({ ...product, minAmount: Number(product.minAmount), maxAmount: Number(product.maxAmount), limit, reason });
    }
    return result;
  }

  async loans(userId: number) {
    const loans = await this.dataSource.getRepository(LoanEntity).find({
      where: { userId }, relations: { product: true, collateralPlan: true }, order: { id: 'DESC' },
    });
    const now = new Date();
    return loans.map((loan) => this.view(loan, loan.product!, now));
  }

  async borrow(userId: number, dto: BorrowDto) {
    const kobo = dto.amount * 100;
    const id = await this.dataSource.transaction(async (db) => {
      const wallet = await lockWallet(db, userId); // before the checks, so two requests cannot both pass
      const product = await db.findOneBy(LoanProductEntity, { code: dto.product });
      if (!product) throw new NotFoundException('That loan is not available');
      const offer = await this.offer(db, userId, product);
      if (!offer.limit) throw new BadRequestException(offer.reason);
      if (kobo < Number(product.minAmount)) {
        throw new BadRequestException(`${product.name} starts from ${naira(Number(product.minAmount))}`);
      }
      if (kobo > offer.limit) throw new BadRequestException(`You can borrow up to ${naira(offer.limit)}`);

      const now = new Date();
      const loan = await db.save(db.create(LoanEntity, {
        userId,
        productCode: product.code,
        principal: kobo,
        principalDue: kobo,
        interestDue: upfrontInterest(kobo, product),
        accruedAt: now,
        dueAt: new Date(now.getTime() + product.termDays * 86_400_000),
        collateralPlanId: offer.collateralPlanId,
        status: 'active',
      }));
      await postToWallet(db, wallet, kobo, `Loan received: ${product.name}`, 'LOAN');
      return loan.id;
    });
    return this.one(userId, id);
  }

  async repay(userId: number, loanId: number, dto: RepayDto) {
    await this.dataSource.transaction(async (db) => {
      const wallet = await lockWallet(db, userId);
      const loan = await db.findOneBy(LoanEntity, { id: loanId, userId });
      if (!loan) throw new NotFoundException('Loan not found');
      if (loan.status !== 'active') throw new BadRequestException('This loan is already repaid');
      const product = await db.findOneByOrFail(LoanProductEntity, { code: loan.productCode });

      const now = new Date();
      const interest = interestOwed(loan, product, now);
      const owed = Number(loan.principalDue) + interest;
      const paid = Math.min(Math.round(dto.amount * 100), owed);
      const minimum = minimumPayment(loan, product, owed);
      if (paid < minimum) {
        throw new BadRequestException(
          product.lockType === 'cooldown'
            ? `${product.name} is repaid in one payment of ${naira(owed)}`
            : `The smallest payment is ${naira(minimum)}`,
        );
      }

      await postToWallet(db, wallet, -paid, `Loan repayment: ${product.name}`, 'LOAN');
      const toInterest = Math.min(paid, interest); // interest is settled first
      loan.interestDue = interest - toInterest;
      loan.principalDue = Number(loan.principalDue) - (paid - toInterest);
      loan.accruedAt = now;
      if (Number(loan.principalDue) === 0 && Number(loan.interestDue) === 0) {
        loan.status = 'repaid';
        loan.repaidAt = now;
      }
      await db.save(loan);
    });
    return this.one(userId, loanId);
  }

  private async offer(db: EntityManager, userId: number, product: LoanProductEntity): Promise<Offer> {
    const no = (reason: string): Offer => ({ limit: 0, reason, collateralPlanId: null });
    if (await db.existsBy(LoanEntity, { userId, status: 'active' })) {
      return no('Repay your current loan before taking another.');
    }

    if (product.cooldownDays) {
      const last = await db.findOne(LoanEntity, {
        where: { userId, productCode: product.code, status: 'repaid' }, order: { repaidAt: 'DESC' },
      });
      const free = last && new Date(last.repaidAt!.getTime() + product.cooldownDays * 86_400_000);
      if (free && free > new Date()) {
        return no(`Available again on ${free.toLocaleDateString('en-NG', { dateStyle: 'medium', timeZone: 'Africa/Lagos' })}.`);
      }
    }

    let limit: number;
    let basis: string;
    let collateralPlanId: number | null = null;
    if (product.collateral) {
      // The biggest active plan of the right kind secures the loan.
      const plan = await db.findOne(SavingsPlanEntity, {
        where: { userId, productCode: product.collateral, status: 'active' }, order: { balance: 'DESC' },
      });
      const label = product.collateral === 'target' ? 'Target Savings' : 'Fixed Savings';
      if (!plan) return no(`Open a ${label} plan first. It secures this loan.`);
      limit = Math.floor((Number(plan.balance) * product.collateralBps) / 10_000);
      basis = `Based on the ${naira(Number(plan.balance))} in “${plan.name}”, which is locked while you owe.`;
      collateralPlanId = plan.id;
    } else {
      limit = Math.floor((await this.moneyIn(db, userId)) * INCOME_SHARE);
      basis = `Based on the money you received in the last ${INCOME_DAYS} days.`;
    }

    limit = Math.min(limit, Number(product.maxAmount));
    if (limit < Number(product.minAmount)) {
      return no(
        product.collateral
          ? `Save more in your ${product.collateral} plan to qualify.`
          : `Receive more money into your account to qualify.`,
      );
    }
    return { limit: limit - (limit % 100), reason: basis, collateralPlanId };
  }

  /** Money received from outside savings and loans, which carry SAV-/LOAN- references. */
  private async moneyIn(db: EntityManager, userId: number): Promise<number> {
    const row = await db
      .createQueryBuilder(TransactionEntity, 't')
      .innerJoin('t.wallet', 'w')
      .select('COALESCE(SUM(t.amount), 0)', 'total')
      .where('w.userId = :userId AND t.type = :type', { userId, type: 'credit' })
      .andWhere('t.createdAt >= :since', { since: new Date(Date.now() - INCOME_DAYS * 86_400_000) })
      .andWhere("t.reference NOT LIKE 'SAV-%' AND t.reference NOT LIKE 'LOAN-%'")
      .getRawOne<{ total: string }>();
    return Number(row!.total);
  }

  private async one(userId: number, loanId: number) {
    return (await this.loans(userId)).find((l) => l.id === loanId)!;
  }

  private view(loan: LoanEntity, product: LoanProductEntity, now: Date) {
    const active = loan.status === 'active';
    const interest = active ? interestOwed(loan, product, now) : 0;
    const owed = active ? Number(loan.principalDue) + interest : 0;
    return {
      id: loan.id,
      product: product.code,
      productName: product.name,
      lockType: product.lockType,
      status: loan.status,
      principal: Number(loan.principal), // all amounts are kobo
      interest,
      owed,
      minimumPayment: active ? minimumPayment(loan, product, owed) : 0,
      dueAt: loan.dueAt,
      overdue: active && now > loan.dueAt,
      lockedPlan: active && loan.collateralPlan ? loan.collateralPlan.name : null,
      createdAt: loan.createdAt,
      repaidAt: loan.repaidAt,
    };
  }
}
