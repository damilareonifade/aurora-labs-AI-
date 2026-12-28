/**
 * Money moving in or out of a wallet for savings and loans.
 *
 * Every such operation runs in one database transaction that locks the customer's wallet
 * row first. That serialises a customer's savings and loan requests, so two of them can
 * never both spend the same money or both pass the same check.
 */
import { BadRequestException, NotFoundException } from '@nestjs/common';
import { EntityManager } from 'typeorm';
import { v4 as uuidv4 } from 'uuid';
import { TransactionEntity } from '../transactions/entities/transaction.entity';
import { WalletEntity } from './entities/wallet.entity';

export async function lockWallet(db: EntityManager, userId: number): Promise<WalletEntity> {
  const wallet = await db.findOne(WalletEntity, { where: { userId }, lock: { mode: 'pessimistic_write' } });
  if (!wallet) throw new NotFoundException('Wallet not found');
  return wallet;
}

/** kobo > 0 credits the wallet, kobo < 0 debits it. The wallet must be locked. */
export async function postToWallet(
  db: EntityManager,
  wallet: WalletEntity,
  kobo: number,
  description: string,
  prefix: 'SAV' | 'LOAN',
): Promise<void> {
  const balance = Number(wallet.balance) + kobo;
  if (balance < 0) throw new BadRequestException('Insufficient wallet balance');
  await db.update(WalletEntity, wallet.id, { balance });
  wallet.balance = balance;
  await db.insert(TransactionEntity, {
    walletId: wallet.id,
    reference: `${prefix}-${uuidv4()}`,
    type: kobo > 0 ? 'credit' : 'debit',
    amount: Math.abs(kobo),
    balanceAfter: balance,
    description,
    counterpartyAccount: null,
  });
}
