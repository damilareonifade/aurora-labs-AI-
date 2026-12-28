import { useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { apiTransfer } from '@/lib/api';
import type { TransferProposal } from '@/lib/assistantApi';
import AuroraButton from '@/components/AuroraButton';

type State = { status: 'pending' | 'sending' | 'cancelled' } | { status: 'sent'; reference: string } | { status: 'failed'; error: string };

/** The only place the chat can move money: the customer presses Confirm. */
export default function TransferCard({ proposal }: { proposal: TransferProposal }) {
  const queryClient = useQueryClient();
  const [state, setState] = useState<State>({ status: 'pending' });

  const confirm = async () => {
    setState({ status: 'sending' }); // removes the button, so it cannot be pressed twice
    try {
      const result = await apiTransfer({ recipient: proposal.recipient, amount: proposal.amount });
      setState({ status: 'sent', reference: result.reference });
    } catch (err) {
      const { statusCode, message } = err as Error & { statusCode?: number };
      setState({
        status: 'failed',
        // Without a response we cannot know whether it went through.
        error: statusCode && statusCode < 500
          ? message
          : 'We could not confirm this transfer. Check your transactions before trying again.',
      });
    }
    queryClient.invalidateQueries({ queryKey: ['wallet'] });
    queryClient.invalidateQueries({ queryKey: ['transactions'] });
  };

  return (
    <div className="card p-3 text-sm" data-testid="transfer-card">
      <p className="font-display font-semibold mb-1">Confirm transfer</p>
      <p>
        <strong>{proposal.amountFormatted}</strong> to {proposal.recipient}
      </p>
      <p className="text-[color:var(--color-text-muted)] mb-2">{proposal.recipientEmail}</p>
      {state.status === 'pending' && (
        <div className="flex gap-2">
          <AuroraButton label="Cancel" variant="outline" size="sm" fullWidth onClick={() => setState({ status: 'cancelled' })} />
          <AuroraButton label="Confirm" variant="primary" size="sm" fullWidth onClick={confirm} />
        </div>
      )}
      {state.status === 'sending' && <p>Sending…</p>}
      {state.status === 'sent' && <p className="text-success break-all">Sent. Reference: {state.reference}</p>}
      {state.status === 'cancelled' && <p className="text-[color:var(--color-text-muted)]">Cancelled. Nothing was sent.</p>}
      {state.status === 'failed' && <p className="text-danger">{state.error}</p>}
    </div>
  );
}
