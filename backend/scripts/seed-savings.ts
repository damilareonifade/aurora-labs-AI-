/**
 * The savings and loan packages, plus example plans for the demo customers:
 *   npm run seed:savings
 *
 * Safe to run again. It updates the packages and only adds examples to demo customers who
 * have no savings yet; it never deletes anything, so nobody is signed out.
 */
import 'dotenv/config';
import 'reflect-metadata';
import { EntityManager, In } from 'typeorm';
import { AppDataSource } from '../data-source';
import { LoanProductEntity } from '../src/loans/entities/loan-product.entity';
import { LOAN_PRODUCTS } from '../src/loans/products';
import { SavingsPlanEntity } from '../src/savings/entities/savings-plan.entity';
import { SavingsProductEntity } from '../src/savings/entities/savings-product.entity';
import { SAVINGS_PRODUCTS, SavingsCode } from '../src/savings/products';
import { UserEntity } from '../src/users/entities/user.entity';
import { lockWallet, postToWallet } from '../src/wallet/ledger';

export async function seedProducts(db: EntityManager): Promise<void> {
  for (const p of SAVINGS_PRODUCTS) await db.upsert(SavingsProductEntity, { ...p, termDays: [...p.termDays] }, ['code']);
  for (const p of LOAN_PRODUCTS) await db.upsert(LoanProductEntity, { ...p }, ['code']);
}

const DAY = 86_400_000;
const at = (days: number) => new Date(Date.now() + days * DAY);

/** One plan per lock method, some of them already unlocked so every state can be seen. */
const EXAMPLES: {
  email: string; product: SavingsCode; name: string; naira: number; openedDaysAgo: number;
  targetNaira?: number; targetInDays?: number; maturesInDays?: number;
}[] = [
  { email: 'ada', product: 'flex', name: 'Spending buffer', naira: 20_000, openedDaysAgo: 20 },
  { email: 'ada', product: 'target', name: 'New laptop', naira: 45_000, openedDaysAgo: 30, targetNaira: 150_000, targetInDays: 60 },
  { email: 'ada', product: 'fixed', name: '90-day lock', naira: 30_000, openedDaysAgo: 95, maturesInDays: -5 },
  { email: 'ada', product: 'emergency', name: 'Rainy day', naira: 15_000, openedDaysAgo: 40 },
  { email: 'bola', product: 'fixed', name: 'Rent', naira: 60_000, openedDaysAgo: 15, maturesInDays: 165 },
  { email: 'chidi', product: 'target', name: 'School fees', naira: 25_000, openedDaysAgo: 25, targetNaira: 100_000, targetInDays: 45 },
];

/** Returns how many plans were added. */
export async function seedDemoPlans(db: EntityManager): Promise<number> {
  const emails = [...new Set(EXAMPLES.map((e) => `${e.email}@demo.auroralabs.test`))];
  const users = await db.findBy(UserEntity, { email: In(emails) });
  let added = 0;
  for (const user of users) {
    if (await db.existsBy(SavingsPlanEntity, { userId: user.id })) continue;
    const wallet = await lockWallet(db, user.id);
    for (const e of EXAMPLES.filter((x) => `${x.email}@demo.auroralabs.test` === user.email)) {
      const kobo = e.naira * 100;
      // Skip rather than overdraw: the customer may have spent their demo money.
      if (Number(wallet.balance) < kobo) continue;
      await postToWallet(db, wallet, -kobo, `Savings: ${e.name}`, 'SAV');
      await db.save(db.create(SavingsPlanEntity, {
        userId: user.id,
        productCode: e.product,
        name: e.name,
        balance: kobo,
        interest: 0,
        accruedAt: at(-e.openedDaysAgo),
        createdAt: at(-e.openedDaysAgo),
        targetAmount: e.targetNaira ? e.targetNaira * 100 : null,
        targetDate: e.targetInDays ? at(e.targetInDays) : null,
        maturesAt: e.maturesInDays === undefined ? null : at(e.maturesInDays),
        status: 'active',
      }));
      added++;
    }
  }
  return added;
}

/** Demo accounts have a published password: keep their examples off real servers. */
export function isLocalDatabase(): boolean {
  const host = process.env.DB_HOST ?? 'localhost';
  return process.env.NODE_ENV !== 'production' && ['localhost', '127.0.0.1', '::1', 'db'].includes(host);
}

async function main() {
  await AppDataSource.initialize();
  try {
    await AppDataSource.transaction(async (db) => {
      await seedProducts(db);
      const added = isLocalDatabase() ? await seedDemoPlans(db) : 0;
      console.log(`${SAVINGS_PRODUCTS.length} savings and ${LOAN_PRODUCTS.length} loan packages; ${added} demo plans added.`);
    });
  } finally {
    await AppDataSource.destroy();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`Nothing was seeded: ${err.message}`);
    process.exit(1);
  });
}
