import { request } from './api';

export type ProductCode = 'flex' | 'target' | 'fixed' | 'emergency';

/** All amounts from the server are kobo; amounts sent to it are naira. */
export const naira = (kobo: number) =>
  new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' }).format(kobo / 100);
export const date = (iso: string) => new Date(iso).toLocaleDateString('en-NG', { dateStyle: 'medium' });

export interface SavingsProduct {
  code: ProductCode;
  name: string;
  description: string;
  lockType: 'none' | 'goal' | 'term' | 'notice';
  annualRateBps: number;
  minAmount: number;
  termDays: number[];
  breakFeeBps: number;
}

export interface SavingsPlan {
  id: number;
  product: ProductCode;
  productName: string;
  name: string;
  status: 'active' | 'closed';
  balance: number;
  interest: number;
  annualRateBps: number;
  targetAmount: number | null;
  targetDate: string | null;
  maturesAt: string | null;
  locked: boolean;
  canDeposit: boolean;
  canWithdraw: boolean;
  canBreak: boolean;
  message: string;
  withdrawal: { amount: number; availableAt: string; ready: boolean } | null;
}

export interface LoanProduct {
  code: ProductCode;
  name: string;
  description: string;
  lockType: 'open' | 'goal_lien' | 'term_lien' | 'cooldown';
  monthlyRateBps: number;
  termDays: number;
  minAmount: number;
  limit: number;
  reason: string;
}

export interface Loan {
  id: number;
  productName: string;
  lockType: LoanProduct['lockType'];
  status: 'active' | 'repaid';
  principal: number;
  owed: number;
  minimumPayment: number;
  dueAt: string;
  overdue: boolean;
  lockedPlan: string | null;
  repaidAt: string | null;
}

export interface QuizQuestion {
  prompt: string;
  options: { id: string; emoji: string; label: string }[];
}

export interface QuizResult {
  code: ProductCode;
  name: string;
  match: number;
  reasons: string[];
  runnerUp: { code: ProductCode; name: string };
}

const send = <T>(method: string, path: string, body?: object) =>
  request<T>(path, { method, body: body && JSON.stringify(body) });

export const getSavingsProducts = () => request<SavingsProduct[]>('/savings/products');
export const getSavingsPlans = () => request<SavingsPlan[]>('/savings/plans');
export const createPlan = (body: {
  product: ProductCode; amount: number; name?: string; targetAmount?: number; targetDate?: string; termDays?: number;
}) => send<SavingsPlan>('POST', '/savings/plans', body);
export const depositToPlan = (id: number, amount: number) => send('POST', `/savings/plans/${id}/deposit`, { amount });
export const withdrawFromPlan = (id: number, body: { amount?: number; breakEarly?: boolean }) =>
  send('POST', `/savings/plans/${id}/withdraw`, body);
export const cancelWithdrawal = (id: number) => send('DELETE', `/savings/plans/${id}/withdrawal`);

export const getLoanProducts = () => request<LoanProduct[]>('/loans/products');
export const getLoans = () => request<Loan[]>('/loans');
export const borrow = (product: ProductCode, amount: number) => send('POST', '/loans', { product, amount });
export const repayLoan = (id: number, amount: number) => send('POST', `/loans/${id}/repay`, { amount });

export const getQuiz = () => request<{ questions: QuizQuestion[] }>('/savings/quiz');
export const finishGame = (answers: string[], threadId?: string) =>
  send<QuizResult>('POST', '/assistant/savings-game', { answers, threadId });
