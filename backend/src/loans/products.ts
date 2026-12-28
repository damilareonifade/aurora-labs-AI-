/** The four loan packages. `npm run seed:products` writes them to the database. */
import { SavingsCode } from '../savings/products';

export type LoanCode = SavingsCode;

/**
 * open       - no lock: repay any amount any time, interest only on what is still owed
 * goal_lien  - locks your Target Savings until the loan is repaid
 * term_lien  - locks your Fixed Savings until repaid; repaid in monthly instalments
 * cooldown   - repaid in one payment, then a waiting period before you can borrow it again
 */
export type LoanLock = 'open' | 'goal_lien' | 'term_lien' | 'cooldown';

export const LOAN_PRODUCTS = [
  {
    code: 'flex', name: 'Flex Loan', lockType: 'open', monthlyRateBps: 300, termDays: 30,
    minAmount: 5_000_00, maxAmount: 100_000_00, collateral: null, collateralBps: 0, cooldownDays: 0,
    description: 'Borrow for a month. Repay any time; you pay interest only on the days you owe.',
  },
  {
    code: 'target', name: 'Target Loan', lockType: 'goal_lien', monthlyRateBps: 250, termDays: 90,
    minAmount: 5_000_00, maxAmount: 500_000_00, collateral: 'target', collateralBps: 15_000, cooldownDays: 0,
    description: 'Borrow up to 1.5 times your Target Savings, which stays locked until you repay.',
  },
  {
    code: 'fixed', name: 'Fixed Loan', lockType: 'term_lien', monthlyRateBps: 150, termDays: 180,
    minAmount: 10_000_00, maxAmount: 1_000_000_00, collateral: 'fixed', collateralBps: 8_000, cooldownDays: 0,
    description: 'Our lowest rate. Borrow up to 80% of your Fixed Savings and repay in six instalments.',
  },
  {
    code: 'emergency', name: 'Emergency Loan', lockType: 'cooldown', monthlyRateBps: 400, termDays: 30,
    minAmount: 2_000_00, maxAmount: 30_000_00, collateral: null, collateralBps: 0, cooldownDays: 7,
    description: 'Small and quick. Repay in one payment; wait 7 days before borrowing it again.',
  },
] as const;
