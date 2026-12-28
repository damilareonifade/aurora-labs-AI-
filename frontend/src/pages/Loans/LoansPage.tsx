import { useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { Link } from 'react-router-dom';
import { Lock } from 'lucide-react';
import AuroraText from '@/components/AuroraText';
import AuroraButton from '@/components/AuroraButton';
import { Loan, LoanProduct, borrow, date, getLoanProducts, getLoans, naira, repayLoan } from '@/lib/financeApi';
import { useMoneyAction } from '@/lib/useMoneyAction';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';

const muted = 'text-[color:var(--color-text-muted)]';

function ProductCard({ product }: { product: LoanProduct }) {
  const { run, busy, error } = useMoneyAction();
  const [amount, setAmount] = useState('');

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const value = Number(amount);
    const terms = `Borrow ${naira(value * 100)}? ${product.monthlyRateBps / 100}% a month, due in ${product.termDays} days.`;
    if (window.confirm(terms) && (await run(() => borrow(product.code, value)))) setAmount('');
  };

  return (
    <li className="card p-4 flex flex-col" data-testid={`loan-product-${product.code}`}>
      <p className="font-display font-semibold">{product.name}</p>
      <p className="font-semibold">{product.monthlyRateBps / 100}% a month · {product.termDays} days</p>
      <p className={cn('text-sm my-2 flex-1', muted)}>{product.description}</p>
      {product.limit ? (
        <form onSubmit={submit} className="space-y-2">
          <p className="text-sm">You can borrow up to <strong>{naira(product.limit)}</strong></p>
          <p className={cn('text-xs', muted)}>{product.reason}</p>
          <input
            className="input-base" type="number" required step={1} min={product.minAmount / 100} max={product.limit / 100}
            placeholder="Amount (₦)" aria-label={`${product.name} amount`} value={amount} onChange={(e) => setAmount(e.target.value)}
          />
          <AuroraButton type="submit" label="Borrow" size="sm" fullWidth loading={busy} />
        </form>
      ) : (
        <p className="text-sm flex gap-1.5"><Lock size={15} className="mt-0.5 shrink-0" />{product.reason}</p>
      )}
      {error && <p role="alert" className="text-danger text-sm mt-2">{error}</p>}
    </li>
  );
}

function LoanCard({ loan }: { loan: Loan }) {
  const { run, busy, error } = useMoneyAction();
  const [amount, setAmount] = useState('');
  const whole = loan.lockType === 'cooldown';
  // Interest can run on for a moment between showing and paying; the server never takes more than is owed.
  const everything = Math.ceil(loan.owed / 100) + (loan.lockType === 'open' ? 1 : 0);
  const repay = async (value: number) => {
    if (await run(() => repayLoan(loan.id, value))) setAmount('');
  };

  return (
    <li className="card p-4" data-testid="loan">
      <div className="flex justify-between gap-2">
        <div>
          <p className="font-display font-semibold">{loan.productName}</p>
          <p className={cn('text-xs', muted)}>Borrowed {naira(loan.principal)}</p>
        </div>
        {loan.status === 'repaid' ? (
          <p className="text-success text-sm font-semibold">Repaid {date(loan.repaidAt!)}</p>
        ) : (
          <div className="text-right">
            <p className="font-semibold">{naira(loan.owed)}</p>
            <p className={cn('text-xs', loan.overdue ? 'text-danger font-semibold' : muted)}>
              {loan.overdue ? 'Overdue since' : 'Due'} {date(loan.dueAt)}
            </p>
          </div>
        )}
      </div>
      {loan.lockedPlan && (
        <p className="flex gap-1.5 text-sm mt-2"><Lock size={15} className="mt-0.5 shrink-0" />“{loan.lockedPlan}” is locked until you repay.</p>
      )}
      {loan.status === 'active' && (
        <div className="mt-3 space-y-2">
          {!whole && (
            <input
              className="input-base" type="number" step="0.01" min={loan.minimumPayment / 100}
              placeholder={`At least ${naira(loan.minimumPayment)}`} aria-label="Repayment amount"
              value={amount} onChange={(e) => setAmount(e.target.value)}
            />
          )}
          <div className="flex gap-2">
            {!whole && <AuroraButton label="Pay amount" size="sm" disabled={!Number(amount)} loading={busy} onClick={() => repay(Number(amount))} />}
            <AuroraButton label="Repay all" size="sm" variant="accent" disabled={busy} onClick={() => repay(everything)} />
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-danger text-sm mt-2">{error}</p>}
    </li>
  );
}

export default function LoansPage() {
  const userId = useAuthStore((s) => s.user?.id);
  const products = useQuery({ queryKey: ['loans', 'products', userId], queryFn: getLoanProducts });
  const loans = useQuery({ queryKey: ['loans', 'mine', userId], queryFn: getLoans });
  const problem = products.error ?? loans.error;

  return (
    <div>
      <AuroraText size="h2" text="Loans" fontFamily="display" className="mb-2" />
      <p className={cn('text-sm mb-6', muted)}>
        One loan at a time. Some are secured on your <Link className="underline" to="/savings">savings</Link>.
      </p>
      {problem && <p role="alert" className="text-danger text-sm mb-4">{(problem as Error).message}</p>}

      <h3 className="font-display font-semibold mb-3">My loans</h3>
      {loans.data?.length === 0 && <p className={cn('card p-4 text-sm mb-6', muted)}>You have not taken a loan.</p>}
      <ul className="grid gap-3 lg:grid-cols-2 items-start mb-6">
        {loans.data?.map((l) => <LoanCard key={l.id} loan={l} />)}
      </ul>

      <h3 className="font-display font-semibold mb-3">Loan packages</h3>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
        {products.data?.map((p) => <ProductCard key={p.code} product={p} />)}
      </ul>
    </div>
  );
}
