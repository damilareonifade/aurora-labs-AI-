import { useQuery } from '@tanstack/react-query';
import { useNavigate, useParams } from 'react-router-dom';
import ReactMarkdown from 'react-markdown';
import { ArrowLeft, Check } from 'lucide-react';
import AuroraText from '@/components/AuroraText';
import { Complaint, ComplaintDetail, ComplaintStatus, getComplaint, listComplaints } from '@/lib/complaintsApi';
import { useAuthStore } from '@/store/authStore';
import { cn } from '@/lib/utils';

const STAGES: { status: ComplaintStatus; label: string; tone: string }[] = [
  { status: 'open', label: 'Received', tone: 'bg-accent-100 text-accent-700' },
  { status: 'in_progress', label: 'Being worked on', tone: 'bg-primary-50 text-primary-400' },
  { status: 'resolved', label: 'Resolved', tone: 'bg-success-light text-success' },
];

const CATEGORIES: Record<string, string> = {
  missing_money: 'Missing money',
  unrecognised_debit: 'Unrecognised debit',
  wrong_transfer: 'Wrong transfer',
  deposit: 'Deposit',
  account: 'Account',
  other: 'Question',
};

const when = (iso: string) => new Date(iso).toLocaleString('en-NG', { dateStyle: 'medium', timeStyle: 'short' });
const muted = 'text-[color:var(--color-text-muted)]';
// Staff can change a complaint at any time, so keep asking while the page is open.
const LIVE = { staleTime: 0, refetchInterval: 15_000 };

function StatusBadge({ status }: { status: ComplaintStatus }) {
  const stage = STAGES.find((s) => s.status === status) ?? STAGES[0];
  return <span className={cn('rounded-full px-2.5 py-0.5 text-xs font-semibold whitespace-nowrap', stage.tone)}>{stage.label}</span>;
}

/** What is happening right now, in words. */
function presentState(c: Complaint): string {
  if (c.latestNote) return c.latestNote;
  if (c.status === 'resolved') return 'This complaint has been marked as resolved.';
  return 'We have recorded your complaint. No member of staff has posted an update yet.';
}

function Detail({ complaint }: { complaint: ComplaintDetail }) {
  const reached = STAGES.findIndex((s) => s.status === complaint.status);
  const history = [
    { id: 0, note: 'Complaint received', createdAt: complaint.createdAt },
    ...complaint.updates,
  ];

  return (
    <div className="space-y-4">
      <div className="card p-4">
        <div className="flex items-start justify-between gap-3 mb-1">
          <AuroraText size="h4" text={CATEGORIES[complaint.category] ?? 'Complaint'} fontFamily="display" />
          <StatusBadge status={complaint.status} />
        </div>
        <p className={cn('text-xs mb-3', muted)}>
          Reference {complaint.reference} · Raised {when(complaint.createdAt)}
        </p>
        <p className="text-sm">{complaint.question}</p>
        {complaint.transactionReference && (
          <p className={cn('text-xs mt-2 break-all', muted)}>Transaction {complaint.transactionReference}</p>
        )}

        <ol className="flex mt-4" aria-label="Progress">
          {STAGES.map((stage, i) => (
            <li key={stage.status} className="flex-1 text-center" aria-current={i === reached ? 'step' : undefined}>
              <div className={cn('h-1.5 mb-1 mx-0.5 rounded-full', i <= reached ? 'bg-success' : 'bg-[color:var(--color-border)]')} />
              <span className={cn('text-xs', i === reached ? 'font-semibold' : muted)}>{stage.label}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="card p-4">
        <h3 className="font-display font-semibold mb-1">
          {complaint.status === 'resolved' ? 'How it was resolved' : "What's happening now"}
        </h3>
        <p className="text-sm mb-4">{presentState(complaint)}</p>
        <ul className="space-y-3 border-l-2 border-[color:var(--color-border)] pl-4">
          {history.map((h) => (
            <li key={h.id} className="text-sm">
              <p>{h.note}</p>
              <p className={cn('text-xs', muted)}>{when(h.createdAt)}</p>
            </li>
          ))}
        </ul>
        {complaint.status === 'resolved' && (
          <p className="flex items-center gap-1.5 mt-3 text-sm font-medium text-success"><Check size={16} /> Resolved</p>
        )}
      </div>

      <div className="card p-4">
        <h3 className="font-display font-semibold mb-3">Conversation</h3>
        {!complaint.conversation.length && (
          <p className={cn('text-sm', muted)}>The conversation for this complaint is no longer available.</p>
        )}
        <div className="space-y-3">
          {complaint.conversation.map((m) => (
            <div key={m.id} className={cn('flex flex-col', m.role === 'user' ? 'items-end' : 'items-start')}>
              <div
                className={cn(
                  'max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words space-y-2 [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4',
                  m.role === 'user' ? 'bg-primary text-white whitespace-pre-wrap' : 'bg-[color:var(--color-input-bg)]',
                )}
              >
                {/* No links or images, as in the chat. */}
                {m.role === 'user' ? m.content : <ReactMarkdown disallowedElements={['a', 'img']} unwrapDisallowed>{m.content}</ReactMarkdown>}
              </div>
              <span className={cn('text-[11px] mt-0.5', muted)}>
                {m.role === 'user' ? 'You' : 'AuroraLabs Support'} · {when(m.createdAt)}
              </span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

export default function ComplaintsPage() {
  const { id } = useParams();
  const navigate = useNavigate();
  // Keyed by user so that signing in as someone else never shows cached complaints.
  const userId = useAuthStore((s) => s.user?.id);
  const list = useQuery({ queryKey: ['complaints', userId], queryFn: listComplaints, ...LIVE });
  const detail = useQuery({
    queryKey: ['complaint', userId, id],
    queryFn: () => getComplaint(id!),
    enabled: !!id,
    ...LIVE,
  });

  return (
    <div>
      <AuroraText size="h2" text="Complaints" fontFamily="display" className="mb-6" />
      {list.isLoading && <p className={muted}>Loading…</p>}
      {list.isError && <p role="alert" className="text-danger text-sm">{(list.error as Error).message}</p>}
      {list.data?.length === 0 && (
        <div className="card p-6 text-sm">You have no complaints. You can raise one with the support chat in the bottom-right corner.</div>
      )}

      {!!list.data?.length && (
        <div className="grid gap-4 lg:grid-cols-[20rem_1fr] items-start">
          <ul className={cn('space-y-2', id && 'hidden lg:block')}>
            {list.data.map((c) => (
              <li key={c.id}>
                <button
                  onClick={() => navigate(`/complaints/${c.id}`)}
                  aria-current={c.id === id ? 'true' : undefined}
                  className={cn('card w-full text-left p-3 hover:shadow-card-md transition-shadow', c.id === id && 'ring-2 ring-accent')}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className="text-sm font-semibold">{CATEGORIES[c.category] ?? 'Complaint'}</span>
                    <StatusBadge status={c.status} />
                  </div>
                  <p className="text-sm truncate">{c.question}</p>
                  <p className={cn('text-xs mt-1', muted)}>Updated {when(c.updatedAt)}</p>
                </button>
              </li>
            ))}
          </ul>

          <div className={cn(!id && 'hidden lg:block')}>
            {id && (
              <button onClick={() => navigate('/complaints')} className="lg:hidden flex items-center gap-1 text-sm mb-3">
                <ArrowLeft size={16} /> All complaints
              </button>
            )}
            {!id && <div className={cn('card p-6 text-sm', muted)}>Choose a complaint to see where it stands.</div>}
            {id && detail.isLoading && <p className={muted}>Loading…</p>}
            {id && detail.isError && <p role="alert" className="text-danger text-sm">{(detail.error as Error).message}</p>}
            {id && detail.data && <Detail complaint={detail.data} />}
          </div>
        </div>
      )}
    </div>
  );
}
