/** The four savings packages. `npm run seed:products` writes them to the database. */
export type SavingsCode = 'flex' | 'target' | 'fixed' | 'emergency';

/**
 * none   - withdraw whenever you like
 * goal   - locked until the goal is reached or its date arrives; breaking early costs
 * term   - locked until the term ends; no top-ups and no early exit
 * notice - ask to withdraw, then wait before the money is released
 */
export type LockType = 'none' | 'goal' | 'term' | 'notice';

export const SAVINGS_PRODUCTS = [
  {
    code: 'flex', name: 'Flex Savings', lockType: 'none', annualRateBps: 800, minAmount: 100_00,
    breakFeeBps: 0, noticeHours: 0, termDays: [] as number[],
    description: 'Save and withdraw whenever you like.',
  },
  {
    code: 'target', name: 'Target Savings', lockType: 'goal', annualRateBps: 1000, minAmount: 500_00,
    breakFeeBps: 100, noticeHours: 0, termDays: [] as number[],
    description: 'Save towards a goal. Locked until you reach it or its date arrives.',
  },
  {
    code: 'fixed', name: 'Fixed Savings', lockType: 'term', annualRateBps: 1500, minAmount: 5_000_00,
    breakFeeBps: 0, noticeHours: 0, termDays: [90, 180, 365],
    description: 'Put money away for a set term at our highest rate. No early withdrawal.',
  },
  {
    code: 'emergency', name: 'Emergency Savings', lockType: 'notice', annualRateBps: 900, minAmount: 100_00,
    breakFeeBps: 0, noticeHours: 24, termDays: [] as number[],
    description: 'A safety net. Withdrawals are released 24 hours after you ask, so you only take it when you mean it.',
  },
] as const;
