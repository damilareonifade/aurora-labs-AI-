/**
 * Demo customers for local development: npm run seed:demo
 *
 * Creates users, their wallets, a consistent transaction history, saved
 * chats, complaints and what staff did about them. Safe to run again: it resets the demo customers' data and touches nobody else.
 */
import 'dotenv/config';
import 'reflect-metadata';
import * as bcrypt from 'bcrypt';
import { EntityManager, In } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { AppDataSource } from '../data-source';
import { LoanEntity } from '../src/loans/entities/loan.entity';
import { SavingsPlanEntity } from '../src/savings/entities/savings-plan.entity';
import { seedDemoPlans, seedProducts } from './seed-savings';
import { ChatMessageEntity } from '../src/assistant/entities/chat-message.entity';
import { ChatThreadEntity } from '../src/assistant/entities/chat-thread.entity';
import { EscalationUpdateEntity } from '../src/assistant/entities/escalation-update.entity';
import { EscalationEntity } from '../src/assistant/entities/escalation.entity';
import { TransactionEntity, TransactionType } from '../src/transactions/entities/transaction.entity';
import { UserEntity } from '../src/users/entities/user.entity';
import { WalletEntity } from '../src/wallet/entities/wallet.entity';

const PASSWORD = 'Password123!';

const CUSTOMERS = [
  { key: 'ada', email: 'ada@demo.auroralabs.test', accountNumber: '9000000001' },
  { key: 'bola', email: 'bola@demo.auroralabs.test', accountNumber: '9000000002' },
  { key: 'chidi', email: 'chidi@demo.auroralabs.test', accountNumber: '9000000003' },
  { key: 'dayo', email: 'dayo@demo.auroralabs.test', accountNumber: '9000000004' },
  { key: 'efe', email: 'efe@demo.auroralabs.test', accountNumber: '9000000005' }, // new, no history
] as const;

type Key = (typeof CUSTOMERS)[number]['key'];

/** Money movements, oldest first, in whole naira. No "from" means a deposit. */
const MOVEMENTS: { daysAgo: number; from?: Key; to: Key; naira: number }[] = [
  { daysAgo: 60, to: 'ada', naira: 250_000 },
  { daysAgo: 55, to: 'bola', naira: 120_000 },
  { daysAgo: 48, to: 'chidi', naira: 80_000 },
  { daysAgo: 41, from: 'ada', to: 'bola', naira: 15_000 },
  { daysAgo: 33, from: 'bola', to: 'chidi', naira: 22_500 },
  { daysAgo: 30, to: 'dayo', naira: 10_000 },
  { daysAgo: 24, from: 'ada', to: 'chidi', naira: 40_000 },
  { daysAgo: 17, from: 'chidi', to: 'ada', naira: 5_000 },
  { daysAgo: 12, to: 'ada', naira: 50_000 },
  { daysAgo: 8, from: 'dayo', to: 'ada', naira: 2_500 },
  { daysAgo: 3, from: 'ada', to: 'bola', naira: 7_500 },
  { daysAgo: 1, from: 'bola', to: 'ada', naira: 3_000 },
];

const daysAgo = (days: number, minutes = 0) => new Date(Date.now() - days * 86_400_000 + minutes * 60_000);

/** These are throwaway accounts with a published password: keep them off real servers. */
function assertLocal(): void {
  const host = process.env.DB_HOST ?? 'localhost';
  if (process.env.NODE_ENV === 'production' || !['localhost', '127.0.0.1', '::1', 'db'].includes(host)) {
    throw new Error(`refusing to seed demo data into "${host}" (production or not a local database)`);
  }
}

/** Removes the demo customers' data, keeping their accounts so nobody is signed out. */
async function clear(db: EntityManager): Promise<void> {
  const users = await db.findBy(UserEntity, { email: In(CUSTOMERS.map((c) => c.email)) });
  if (!users.length) return;
  const userId = In(users.map((u) => u.id));
  const wallets = await db.findBy(WalletEntity, { userId });
  await db.delete(ChatThreadEntity, { userId });
  await db.delete(EscalationEntity, { userId });
  await db.delete(LoanEntity, { userId }); // before the plans that secure them
  await db.delete(SavingsPlanEntity, { userId });
  if (wallets.length) await db.delete(TransactionEntity, { walletId: In(wallets.map((w) => w.id)) });
}

async function seed(db: EntityManager): Promise<void> {
  const passwordHash = await bcrypt.hash(PASSWORD, 10);
  const people = {} as Record<Key, { user: UserEntity; wallet: WalletEntity; balance: number }>;

  // users -> wallets (one each)
  for (const { key, email, accountNumber } of CUSTOMERS) {
    const existing = await db.findOneBy(UserEntity, { email });
    const user = await db.save(
      db.create(UserEntity, { ...existing, email, passwordHash, accountNumber, createdAt: daysAgo(61) }),
    );
    const wallet = await db.save(db.create(WalletEntity, {
      ...(await db.findOneBy(WalletEntity, { userId: user.id })),
      userId: user.id, balance: 0, currency: 'NGN', createdAt: daysAgo(61),
    }));
    people[key] = { user, wallet, balance: 0 };
  }

  // wallets -> transactions, keeping the running balance the way the app does
  const ledger: TransactionEntity[] = [];
  const record = async (
    key: Key, type: TransactionType, kobo: number, at: Date, description: string, counterparty: string | null,
  ) => {
    const person = people[key];
    person.balance += type === 'credit' ? kobo : -kobo;
    if (person.balance < 0) throw new Error(`seed data overdraws ${key}`);
    const saved = await db.save(
      db.create(TransactionEntity, {
        walletId: person.wallet.id,
        reference: uuidv4(),
        type,
        amount: kobo,
        balanceAfter: person.balance,
        description,
        counterpartyAccount: counterparty,
        createdAt: at,
      }),
    );
    ledger.push(saved);
  };

  for (const { daysAgo: days, from, to, naira } of MOVEMENTS) {
    const kobo = naira * 100;
    const at = daysAgo(days);
    if (!from) {
      await record(to, 'credit', kobo, at, 'Deposit', null);
      continue;
    }
    const sender = people[from].user.accountNumber;
    const receiver = people[to].user.accountNumber;
    await record(from, 'debit', kobo, at, `Transfer to ${receiver}`, receiver);
    await record(to, 'credit', kobo, at, `Transfer from ${sender}`, sender);
  }

  for (const { wallet, balance } of Object.values(people)) {
    await db.update(WalletEntity, wallet.id, { balance });
  }

  // users -> conversations -> messages
  const conversation = async (key: Key, days: number, messages: [string, string][]) => {
    const thread = await db.save(
      db.create(ChatThreadEntity, {
        userId: people[key].user.id,
        title: messages[0][0].slice(0, 80),
        createdAt: daysAgo(days),
        updatedAt: daysAgo(days, messages.length),
      }),
    );
    for (const [i, [question, answer]] of messages.entries()) {
      // Saved one at a time: the order they are shown in is the order of their ids.
      for (const [role, content] of [['user', question], ['assistant', answer]] as const) {
        await db.save(db.create(ChatMessageEntity, { threadId: thread.id, role, content, createdAt: daysAgo(days, i) }));
      }
    }
    return thread.id;
  };

  // conversations -> complaints -> staff updates
  const complaint = async (
    key: Key, days: number, threadId: string, category: string, question: string,
    transactionReference: string, updates: [number, string, string][] = [],
  ) => {
    const { id } = await db.save(
      db.create(EscalationEntity, {
        userId: people[key].user.id,
        threadId,
        category,
        question,
        transactionReference,
        status: updates.at(-1)?.[1] ?? 'open',
        createdAt: daysAgo(days),
      }),
    );
    for (const [ago, status, note] of updates) {
      await db.save(db.create(EscalationUpdateEntity, { escalationId: id, status, note, createdAt: daysAgo(ago) }));
    }
  };

  const own = (key: Key, type: TransactionType, naira: number) =>
    ledger.find((t) => t.walletId === people[key].wallet.id && t.type === type && t.amount === naira * 100)!.reference;

  const wrongTransfer = await conversation('ada', 2, [
    [
      'I sent money to the wrong account',
      'I can see your transfer of ₦7,500.00 to 9000000002. Would you like me to log a complaint about it?',
    ],
    ['Yes, please log it', 'Your complaint is recorded. Logging it does not reverse the payment.'],
  ]);
  await complaint('ada', 2, wrongTransfer, 'wrong_transfer',
    'I sent ₦7,500.00 to the wrong account and would like it looked into.', own('ada', 'debit', 7_500),
    [[1, 'in_progress', 'We are reviewing the transfer and will contact the receiving customer. No money has been returned yet.']]);

  const deposit = await conversation('ada', 11, [
    [
      'My deposit of 50,000 did not show up',
      'I can see a deposit of ₦50,000.00 on your account. Would you like me to log it for staff to confirm?',
    ],
    ['Yes, log it', 'Recorded for staff to review.'],
  ]);
  await complaint('ada', 11, deposit, 'deposit', 'My deposit of ₦50,000.00 did not show up.', own('ada', 'credit', 50_000), [
    [10, 'in_progress', 'We are checking the deposit against our records.'],
    [9, 'resolved', 'The ₦50,000.00 deposit is on your account and counted in your balance. No money is missing.'],
  ]);

  const fees = await conversation('chidi', 5, [
    ['What are the transfer fees?', 'I do not have that information. Would you like me to pass the question on?'],
    ['Yes', 'Recorded for staff to review.'],
  ]);
  await complaint('chidi', 5, fees, 'other', 'Please tell me what the transfer fees are.', '');

  await conversation('bola', 6, [
    ['How do I add money to my wallet?', 'Open the Wallets page, choose Fund Wallet, enter an amount and confirm.'],
  ]);

  await seedProducts(db);
  await seedDemoPlans(db);
  for (const person of Object.values(people)) {
    person.balance = Number((await db.findOneByOrFail(WalletEntity, { id: person.wallet.id })).balance);
  }

  console.log(`\nSign in with any of these. Password: ${PASSWORD}\n`);
  for (const { key, email, accountNumber } of CUSTOMERS) {
    const naira = (people[key].balance / 100).toLocaleString('en-NG', { minimumFractionDigits: 2 });
    console.log(`  ${email.padEnd(30)} ${accountNumber}  ₦${naira}`);
  }
}

async function main() {
  assertLocal();
  await AppDataSource.initialize();
  try {
    // All or nothing: a failure leaves the database as it was.
    await AppDataSource.transaction(async (db) => {
      await clear(db);
      await seed(db);
    });
  } finally {
    await AppDataSource.destroy();
  }
}

main().catch((err) => {
  console.error(`Nothing was seeded: ${err.message}`);
  process.exit(1);
});
