/** The lock rules. Pure functions of a plan and the time, so they can be tested directly. */
import { interestKobo } from '../money/interest';
import { SavingsPlanEntity } from './entities/savings-plan.entity';
import { SavingsProductEntity } from './entities/savings-product.entity';

/** Interest owed now. A fixed plan stops earning when it matures. */
export function interestNow(plan: SavingsPlanEntity, product: SavingsProductEntity, now: Date): number {
  const until = plan.maturesAt && plan.maturesAt < now ? plan.maturesAt : now;
  return Number(plan.interest) + interestKobo(Number(plan.balance), product.annualRateBps, plan.accruedAt, until);
}

export interface LockState {
  locked: boolean; // money cannot simply be taken out now
  canDeposit: boolean;
  canWithdraw: boolean;
  canBreak: boolean; // early exit, at a cost
  message: string;
  withdrawal: { amount: number; availableAt: Date; ready: boolean } | null;
}

const day = (d: Date) =>
  new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short' }).format(d);

/** heldByLoan: an unrepaid loan is secured on this plan. */
export function lockState(
  plan: SavingsPlanEntity,
  product: SavingsProductEntity,
  now: Date,
  heldByLoan: boolean,
): LockState {
  const state: LockState = {
    locked: false, canDeposit: true, canWithdraw: true, canBreak: false,
    message: 'Withdraw whenever you like.', withdrawal: null,
  };
  if (plan.status === 'closed') {
    return { ...state, canDeposit: false, canWithdraw: false, message: 'Closed.' };
  }

  switch (product.lockType) {
    case 'goal': {
      const reached = Number(plan.balance) >= Number(plan.targetAmount);
      const due = !!plan.targetDate && now >= plan.targetDate;
      if (reached || due) {
        state.message = reached ? 'Goal reached. Ready to withdraw.' : 'Target date reached. Ready to withdraw.';
      } else {
        Object.assign(state, {
          locked: true, canWithdraw: false, canBreak: true,
          message: `Locked until you reach your goal or ${day(plan.targetDate!)}. Breaking early costs ${product.breakFeeBps / 100}% and you lose the interest.`,
        });
      }
      break;
    }
    case 'term': {
      state.canDeposit = false;
      if (now >= plan.maturesAt!) state.message = 'Matured. Ready to withdraw with interest.';
      else Object.assign(state, { locked: true, canWithdraw: false, message: `Locked until ${day(plan.maturesAt!)}. No early withdrawal.` });
      break;
    }
    case 'notice': {
      state.locked = true;
      state.message = `Ask to withdraw and the money is released ${product.noticeHours} hours later.`;
      if (plan.withdrawalAmount) {
        const availableAt = plan.withdrawalAvailableAt!;
        const ready = now >= availableAt;
        state.withdrawal = { amount: Number(plan.withdrawalAmount), availableAt, ready };
        state.canWithdraw = ready;
        state.message = ready ? 'Your withdrawal is ready to collect.' : `Your withdrawal is released on ${day(availableAt)}.`;
      }
      break;
    }
  }

  if (heldByLoan) {
    Object.assign(state, {
      locked: true, canWithdraw: false, canBreak: false,
      message: 'Held as security for your loan until it is repaid.',
    });
  }
  return state;
}
