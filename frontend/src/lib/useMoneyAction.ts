import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';

/** Runs one money action at a time and refreshes everything it could have changed. */
export function useMoneyAction() {
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const run = async (action: () => Promise<unknown>): Promise<boolean> => {
    setBusy(true);
    setError('');
    let ok = false;
    try {
      await action();
      ok = true;
    } catch (err) {
      const { statusCode, message } = err as Error & { statusCode?: number };
      // Without a clear refusal we cannot know whether it went through.
      setError(statusCode && statusCode < 500 ? message : 'We could not confirm that. Check your balance before trying again.');
    }
    await Promise.all(
      ['wallet', 'transactions', 'savings', 'loans'].map((key) => queryClient.invalidateQueries({ queryKey: [key] })),
    );
    setBusy(false);
    return ok;
  };

  return { run, busy, error };
}
