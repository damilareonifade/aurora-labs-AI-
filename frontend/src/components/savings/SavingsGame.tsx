import { useState } from 'react';
import { Link } from 'react-router-dom';
import AuroraButton from '@/components/AuroraButton';
import { QuizQuestion, QuizResult, finishGame } from '@/lib/financeApi';
import { cn } from '@/lib/utils';

/** Savings Quest: one question per level, then the package that fits. The server does the scoring. */
export default function SavingsGame({ questions, threadId, onStart }: {
  questions: QuizQuestion[]; threadId?: string; onStart?: () => void;
}) {
  const [answers, setAnswers] = useState<string[]>([]);
  const [result, setResult] = useState<QuizResult>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const level = answers.length;
  const question = questions[level];

  const score = async (all: string[]) => {
    setBusy(true);
    setError('');
    try {
      setResult(await finishGame(all, threadId));
    } catch (err) {
      setError((err as Error).message);
    }
    setBusy(false);
  };

  const answer = (id: string) => {
    const all = [...answers, id];
    setAnswers(all);
    if (all.length === questions.length) score(all);
  };

  const restart = () => {
    setAnswers([]);
    setResult(undefined);
    setError('');
  };

  return (
    <div className="card p-3 text-sm w-full" data-testid="savings-game">
      <div className="flex items-center justify-between mb-2">
        <p className="font-display font-semibold">🎮 Savings Quest</p>
        <p className="text-xs text-[color:var(--color-text-muted)]">⭐ {level * 100} pts</p>
      </div>
      <div className="flex gap-1 mb-3" role="progressbar" aria-valuenow={level} aria-valuemin={0} aria-valuemax={questions.length}>
        {questions.map((_, i) => (
          <span key={i} className={cn('h-1.5 flex-1 rounded-full', i < level ? 'bg-accent' : 'bg-[color:var(--color-border)]')} />
        ))}
      </div>

      {question && (
        <>
          <p className="mb-2 font-medium">{question.prompt}</p>
          <div className="space-y-1.5">
            {question.options.map((o) => (
              <button
                key={o.id}
                onClick={() => answer(o.id)}
                className="card w-full flex items-center gap-2 px-3 py-2 text-left hover:bg-[color:var(--color-input-bg)] hover:scale-[1.02] transition-transform"
              >
                <span className="text-lg">{o.emoji}</span>
                {o.label}
              </button>
            ))}
          </div>
          {level > 0 && (
            <button className="mt-2 text-xs underline text-[color:var(--color-text-muted)]" onClick={() => setAnswers(answers.slice(0, -1))}>
              Back one level
            </button>
          )}
        </>
      )}

      {!question && busy && <p className="animate-pulse">Opening your treasure chest…</p>}
      {error && (
        <div className="space-y-2">
          <p role="alert" className="text-danger">{error}</p>
          <AuroraButton label="Try again" size="sm" onClick={() => score(answers)} />
        </div>
      )}

      {result && (
        <div className="space-y-2">
          <p className="text-3xl text-center" aria-hidden>🏆</p>
          <p className="text-center font-display font-semibold text-base">{result.name}</p>
          <p className="text-center text-xs text-[color:var(--color-text-muted)]">{result.match}% match · runner-up: {result.runnerUp.name}</p>
          <ul className="list-disc pl-4">
            {result.reasons.map((r) => <li key={r}>Because {r}.</li>)}
          </ul>
          <Link to={`/savings?open=${result.code}`} onClick={onStart} className="block text-center rounded-lg bg-accent text-accent-foreground font-semibold py-2">
            Start {result.name}
          </Link>
          <button className="block mx-auto text-xs underline text-[color:var(--color-text-muted)]" onClick={restart}>Play again</button>
        </div>
      )}
    </div>
  );
}
