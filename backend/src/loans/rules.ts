import { interestKobo } from '../money/interest';
import { LoanProductEntity } from './entities/loan-product.entity';
import { LoanEntity } from './entities/loan.entity';

/** Flex charges for the days owed; the others fix their interest when the money is lent. */
export function interestOwed(loan: LoanEntity, product: LoanProductEntity, now: Date): number {
  const fixed = Number(loan.interestDue);
  if (product.lockType !== 'open') return fixed;
  return fixed + interestKobo(Number(loan.principalDue), product.monthlyRateBps * 12, loan.accruedAt, now);
}

export function upfrontInterest(principal: number, product: LoanProductEntity): number {
  if (product.lockType === 'open') return 0;
  return Math.floor((principal * product.monthlyRateBps * product.termDays) / (10_000 * 30));
}

/** The smallest repayment accepted, given what is still owed. */
export function minimumPayment(loan: LoanEntity, product: LoanProductEntity, owed: number): number {
  if (product.lockType === 'cooldown') return owed;
  if (product.lockType === 'term_lien') {
    const total = Number(loan.principal) + upfrontInterest(Number(loan.principal), product);
    return Math.min(owed, Math.ceil(total / Math.round(product.termDays / 30)));
  }
  return Math.min(owed, 100);
}
