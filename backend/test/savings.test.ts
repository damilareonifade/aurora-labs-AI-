import { strict as assert } from 'node:assert';
import { test } from 'node:test';
import { LoanProductEntity } from '../src/loans/entities/loan-product.entity';
import { LoanEntity } from '../src/loans/entities/loan.entity';
import { LOAN_PRODUCTS } from '../src/loans/products';
import { interestOwed, minimumPayment, upfrontInterest } from '../src/loans/rules';
import { interestKobo } from '../src/money/interest';
import { SavingsPlanEntity } from '../src/savings/entities/savings-plan.entity';
import { SavingsProductEntity } from '../src/savings/entities/savings-product.entity';
import { SAVINGS_PRODUCTS, SavingsCode } from '../src/savings/products';
import { quizQuestions, scoreQuiz } from '../src/savings/quiz';
import { interestNow, lockState } from '../src/savings/rules';

const NOW = new Date('2026-06-01T12:00:00Z');
const days = (n: number) => new Date(NOW.getTime() + n * 86_400_000);
const savings = (code: SavingsCode) => SAVINGS_PRODUCTS.find((p) => p.code === code) as unknown as SavingsProductEntity;
const loanProduct = (code: SavingsCode) => LOAN_PRODUCTS.find((p) => p.code === code) as unknown as LoanProductEntity;
const plan = (over: Partial<SavingsPlanEntity> = {}) =>
  ({ balance: 100_000_00, interest: 0, accruedAt: days(-365), status: 'active', ...over }) as SavingsPlanEntity;

test('interest is simple, by time, and never negative', () => {
  assert.equal(interestKobo(100_000_00, 1000, days(-365), NOW), 10_000_00);
  assert.equal(interestKobo(100_000_00, 1000, NOW, days(-1)), 0);
});

test('flex is never locked', () => {
  const state = lockState(plan(), savings('flex'), NOW, false);
  assert.deepEqual([state.locked, state.canWithdraw, state.canDeposit], [false, true, true]);
});

test('target unlocks at the goal or the date, and can be broken before', () => {
  const p = plan({ targetAmount: 200_000_00, targetDate: days(10) });
  const locked = lockState(p, savings('target'), NOW, false);
  assert.deepEqual([locked.canWithdraw, locked.canBreak], [false, true]);
  assert.equal(lockState(plan({ ...p, balance: 200_000_00 }), savings('target'), NOW, false).canWithdraw, true);
  assert.equal(lockState(p, savings('target'), days(10), false).canWithdraw, true);
});

test('fixed has no top-ups or early exit, and stops earning at maturity', () => {
  const p = plan({ maturesAt: days(1) });
  const state = lockState(p, savings('fixed'), NOW, false);
  assert.deepEqual([state.canWithdraw, state.canBreak, state.canDeposit], [false, false, false]);
  assert.equal(lockState(p, savings('fixed'), days(1), false).canWithdraw, true);
  const matured = plan({ accruedAt: days(-365), maturesAt: NOW });
  assert.equal(interestNow(matured, savings('fixed'), days(500)), 15_000_00);
});

test('emergency releases only after notice', () => {
  const idle = lockState(plan(), savings('emergency'), NOW, false);
  assert.equal(idle.withdrawal, null);
  const pending = plan({ withdrawalAmount: 5_000_00, withdrawalAvailableAt: days(1) });
  assert.equal(lockState(pending, savings('emergency'), NOW, false).canWithdraw, false);
  assert.equal(lockState(pending, savings('emergency'), days(1), false).canWithdraw, true);
});

test('a plan securing a loan cannot be withdrawn or broken', () => {
  const p = plan({ targetAmount: 1, targetDate: days(-1) });
  const state = lockState(p, savings('target'), NOW, true);
  assert.deepEqual([state.canWithdraw, state.canBreak], [false, false]);
});

test('each loan lock sets its own repayment rule', () => {
  const loan = (over: Partial<LoanEntity>) =>
    ({ principal: 60_000_00, principalDue: 60_000_00, interestDue: 0, accruedAt: days(-30), ...over }) as LoanEntity;
  assert.equal(upfrontInterest(60_000_00, loanProduct('flex')), 0);
  assert.equal(interestOwed(loan({}), loanProduct('flex'), NOW), interestKobo(60_000_00, 3600, days(-30), NOW));
  assert.equal(upfrontInterest(60_000_00, loanProduct('fixed')), 5_400_00);
  assert.equal(minimumPayment(loan({}), loanProduct('fixed'), 65_400_00), 10_900_00);
  assert.equal(minimumPayment(loan({}), loanProduct('emergency'), 62_400_00), 62_400_00);
});

test('the game can recommend every package, the same way every time', () => {
  assert.equal(scoreQuiz(['goal', 'date', 'focus', 'bit', 'yes'])!.code, 'target');
  assert.equal(scoreQuiz(['rainy', 'surprise', 'emergencyOnly', 'cushion', 'no'])!.code, 'emergency');
  assert.equal(scoreQuiz(['grow', 'later', 'dip', 'chunk', 'yes'])!.code, 'fixed');
  assert.equal(scoreQuiz(['aside', 'anytime', 'freedom', 'leftover', 'barely'])!.code, 'flex');
  assert.equal(scoreQuiz(['goal']), null);
  assert.equal(scoreQuiz(['x', 'date', 'focus', 'bit', 'yes']), null);
  assert.ok(!JSON.stringify(quizQuestions()).includes('points'));
});
