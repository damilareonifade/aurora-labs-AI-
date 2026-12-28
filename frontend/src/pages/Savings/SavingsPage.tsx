import { useEffect, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useSearchParams } from 'react-router-dom';
import { Lock, Unlock } from 'lucide-react';
import AuroraText from '@/components/AuroraText';
import AuroraButton from '@/components/AuroraButton';
import AuroraInput from '@/components/AuroraInput';
import SavingsGame from '@/components/savings/SavingsGame';
import {
  SavingsPlan, SavingsProduct, cancelWithdrawal, createPlan, date, depositToPlan, getQuiz,
  getSavingsPlans, getSavingsProducts, naira, withdrawFromPlan,
} from '@/lib/financeApi';
import { useMoneyAction } from '@/lib/useMoneyAction';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';

const muted = 'text-[color:var(--color-text-muted)]';
const inDays = (n: number) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);

function OpenForm({ product, onDone }: { product: SavingsProduct; onDone: () => void }) {
  const { run, busy, error } = useMoneyAction();
  const [name, setName] = useState('');
  const [amount, setAmount] = useState('');
  const [goal, setGoal] = useState('');
  const [goalDate, setGoalDate] = useState(inDays(90));
  const [term, setTerm] = useState(product.termDays[0]);
  const form = useRef<HTMLFormElement>(null);
  // Braces matter: newer browsers return a promise here, which React would call as a clean-up.
  useEffect(() => {
    form.current?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  }, []);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const ok = await run(() => createPlan({
      product: product.code,
      amount: Number(amount),
      name: name || undefined,
      ...(product.lockType === 'goal' && { targetAmount: Number(goal), targetDate: goalDate }),
      ...(product.lockType === 'term' && { termDays: term }),
    }));
    if (ok) onDone();
  };

  return (
    <form ref={form} onSubmit={submit} className="card p-4 mb-6 grid gap-3 sm:grid-cols-2" aria-label={`Start ${product.name}`}>
      <h3 className="font-display font-semibold sm:col-span-2">Start {product.name}</h3>
      <AuroraInput label="Plan name (optional)" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
      <AuroraInput
        label="Amount from wallet (₦)" type="number" required step={1} min={product.minAmount / 100}
        value={amount} onChange={(e) => setAmount(e.target.value)}
      />
      {product.lockType === 'goal' && (
        <>
          <AuroraInput label="Goal amount (₦)" type="number" required step={1} min={1} value={goal} onChange={(e) => setGoal(e.target.value)} />
          <AuroraInput label="Goal date" type="date" required min={inDays(7)} value={goalDate} onChange={(e) => setGoalDate(e.target.value)} />
        </>
      )}
      {product.lockType === 'term' && (
        <label className="text-sm font-medium flex flex-col gap-1.5">
          Lock for
          <select className="input-base" value={term} onChange={(e) => setTerm(Number(e.target.value))}>
            {product.termDays.map((d) => <option key={d} value={d}>{d} days</option>)}
          </select>
        </label>
      )}
      {error && <p role="alert" className="text-danger text-sm sm:col-span-2">{error}</p>}
      <div className="flex gap-2 sm:col-span-2">
        <AuroraButton type="submit" label="Start saving" loading={busy} />
        <AuroraButton label="Cancel" variant="outline" onClick={onDone} />
      </div>
    </form>
  );
}

function PlanCard({ plan }: { plan: SavingsPlan }) {
  const { run, busy, error } = useMoneyAction();
  const [amount, setAmount] = useState('');
  const value = Number(amount);
  const partial = plan.product === 'flex' || plan.product === 'emergency';
  const act = async (action: () => Promise<unknown>) => {
    if (await run(action)) setAmount('');
  };

  const breakPlan = () => {
    if (window.confirm('Break this plan early? You pay the fee and lose the interest earned.')) {
      act(() => withdrawFromPlan(plan.id, { breakEarly: true }));
    }
  };

  return (
    <li className="card p-4" data-testid={`plan-${plan.product}`}>
      <div className="flex justify-between gap-2">
        <div>
          <p className="font-display font-semibold">{plan.name}</p>
          <p className={cn('text-xs', muted)}>{plan.productName} · {plan.annualRateBps / 100}% a year</p>
        </div>
        <div className="text-right">
          <p className="font-semibold">{naira(plan.balance)}</p>
          <p className="text-xs text-success">+{naira(plan.interest)} interest</p>
        </div>
      </div>

      {plan.targetAmount && (
        <div className="mt-3">
          <div className="h-2 rounded-full bg-[color:var(--color-border)] overflow-hidden">
            <div className="h-full bg-success" style={{ width: `${Math.min(100, (plan.balance / plan.targetAmount) * 100)}%` }} />
          </div>
          <p className={cn('text-xs mt-1', muted)}>Goal {naira(plan.targetAmount)} by {date(plan.targetDate!)}</p>
        </div>
      )}

      <p className="flex items-start gap-1.5 text-sm mt-3">
        {!plan.locked && plan.status === 'active' ? <Unlock size={15} className="text-success mt-0.5 shrink-0" /> : <Lock size={15} className="mt-0.5 shrink-0" />}
        {plan.message}
      </p>

      {plan.status === 'active' && (
        <div className="mt-3 space-y-2">
          {(plan.canDeposit || (partial && !plan.withdrawal)) && (
            <input
              className="input-base" type="number" min={1} step={1} placeholder="Amount (₦)"
              aria-label={`Amount for ${plan.name}`} value={amount} onChange={(e) => setAmount(e.target.value)}
            />
          )}
          <div className="flex flex-wrap gap-2">
            {plan.canDeposit && (
              <AuroraButton label="Add money" size="sm" disabled={!value} loading={busy} onClick={() => act(() => depositToPlan(plan.id, value))} />
            )}
            {plan.product === 'emergency' && !plan.withdrawal && plan.canWithdraw && (
              <AuroraButton label={value ? 'Request withdrawal' : 'Request all'} size="sm" variant="outline" disabled={busy}
                onClick={() => act(() => withdrawFromPlan(plan.id, value ? { amount: value } : {}))} />
            )}
            {plan.withdrawal && (
              <>
                <AuroraButton label={`Collect ${naira(plan.withdrawal.amount)}`} size="sm" variant="accent" disabled={busy || !plan.canWithdraw}
                  onClick={() => act(() => withdrawFromPlan(plan.id, {}))} />
                <AuroraButton label="Cancel request" size="sm" variant="ghost" disabled={busy} onClick={() => act(() => cancelWithdrawal(plan.id))} />
              </>
            )}
            {plan.product !== 'emergency' && plan.canWithdraw && (
              <AuroraButton label={plan.product === 'flex' && value ? 'Withdraw' : 'Withdraw all'} size="sm" variant="outline" disabled={busy}
                onClick={() => act(() => withdrawFromPlan(plan.id, plan.product === 'flex' && value ? { amount: value } : {}))} />
            )}
            {plan.canBreak && <AuroraButton label="Break early" size="sm" variant="outline-danger" disabled={busy} onClick={breakPlan} />}
          </div>
        </div>
      )}
      {error && <p role="alert" className="text-danger text-sm mt-2">{error}</p>}
    </li>
  );
}

export default function SavingsPage() {
  const userId = useAuthStore((s) => s.user?.id);
  const [params, setParams] = useSearchParams();
  const [playing, setPlaying] = useState(false);
  const products = useQuery({ queryKey: ['savings', 'products'], queryFn: getSavingsProducts });
  const plans = useQuery({ queryKey: ['savings', 'plans', userId], queryFn: getSavingsPlans });
  const quiz = useQuery({ queryKey: ['savings', 'quiz'], queryFn: getQuiz, enabled: playing });
  // In the address, so the game in the chat can link straight to a package.
  const chosen = products.data?.find((p) => p.code === params.get('open'));
  const problem = products.error ?? plans.error;

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-3 mb-6">
        <AuroraText size="h2" text="Savings" fontFamily="display" />
        <AuroraButton label={playing ? 'Close game' : '🎮 Help me choose'} variant="accent" onClick={() => setPlaying(!playing)} />
      </div>
      {problem && <p role="alert" className="text-danger text-sm mb-4">{(problem as Error).message}</p>}
      {playing && quiz.data && <div className="max-w-md mb-6"><SavingsGame questions={quiz.data.questions} /></div>}

      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4 mb-6">
        {products.data?.map((p) => (
          <li key={p.code} className={cn('card p-4 flex flex-col', chosen?.code === p.code && 'ring-2 ring-accent')}>
            <p className="font-display font-semibold">{p.name}</p>
            <p className="text-success font-semibold">{p.annualRateBps / 100}% a year</p>
            <p className={cn('text-sm my-2 flex-1', muted)}>{p.description}</p>
            <p className={cn('text-xs mb-2', muted)}>From {naira(p.minAmount)}</p>
            <AuroraButton label={`Start ${p.name}`} size="sm" variant="outline" onClick={() => setParams({ open: p.code })} />
          </li>
        ))}
      </ul>

      {chosen && <OpenForm key={chosen.code} product={chosen} onDone={() => setParams({})} />}

      <h3 className="font-display font-semibold mb-3">My plans</h3>
      {plans.data?.length === 0 && <p className={cn('card p-4 text-sm', muted)}>You have no savings plans yet.</p>}
      <ul className="grid gap-3 lg:grid-cols-2 items-start">
        {plans.data?.map((p) => <PlanCard key={p.id} plan={p} />)}
      </ul>
    </div>
  );
}
