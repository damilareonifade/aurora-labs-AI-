import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, History, Plus, Send, Trash2, X } from 'lucide-react';
import ReactMarkdown from 'react-markdown';
import { Thread, deleteThread, listThreads } from '@/lib/assistantApi';
import { cn } from '@/lib/utils';
import SavingsGame from '@/components/savings/SavingsGame';
import TransferCard from './TransferCard';
import { useChat } from './useChat';

const STARTERS = ['What is my balance?', 'Show my recent transactions', 'I have a complaint', 'I want to send money', 'Help me choose a savings plan'];
const iconButton = 'p-2 rounded-lg hover:bg-white/10 transition-colors';

export default function ChatPanel({ hidden, onClose }: { hidden: boolean; onClose: () => void }) {
  const chat = useChat();
  const [draft, setDraft] = useState('');
  const [threads, setThreads] = useState<Thread[] | null>(null); // non-null while history is showing
  const [historyError, setHistoryError] = useState('');
  const end = useRef<HTMLDivElement>(null);

  useEffect(() => {
    end.current?.scrollIntoView();
  }, [chat.messages, chat.step, hidden, threads]);

  const history = async (action?: () => Promise<void>) => {
    setHistoryError('');
    try {
      await action?.();
      setThreads(await listThreads());
    } catch (err) {
      setHistoryError((err as Error).message);
      setThreads((current) => current ?? []);
    }
  };

  const openThread = (id?: string) => {
    setThreads(null);
    chat.open(id);
  };

  const remove = (id: string) => {
    if (!window.confirm('Delete this conversation?')) return;
    history(async () => {
      await deleteThread(id);
      if (id === chat.threadId) chat.open(undefined);
    });
  };

  const submit = (text: string) => {
    if (chat.busy) return;
    chat.send(text);
    setDraft('');
  };

  return (
    <section
      aria-label="Customer care chat"
      className={cn(
        'fixed z-50 inset-0 sm:inset-auto sm:right-5 sm:bottom-24 sm:w-96 sm:h-[36rem] sm:max-h-[calc(100vh-7rem)]',
        'card sm:shadow-2xl overflow-hidden flex flex-col',
        hidden && 'hidden',
      )}
    >
      <header className="flex items-center gap-1 px-3 py-2 bg-primary text-white">
        {threads ? (
          <button className={iconButton} onClick={() => setThreads(null)} aria-label="Back to chat"><ArrowLeft size={18} /></button>
        ) : (
          <button className={iconButton} onClick={() => history()} aria-label="Past conversations"><History size={18} /></button>
        )}
        <h2 className="flex-1 font-display font-semibold">{threads ? 'Conversations' : 'AuroraLabs Support'}</h2>
        <button className={iconButton} onClick={() => openThread(undefined)} aria-label="New conversation"><Plus size={18} /></button>
        <button className={iconButton} onClick={onClose} aria-label="Close chat"><X size={18} /></button>
      </header>

      {threads ? (
        <ul className="flex-1 overflow-y-auto scrollbar-thin p-2">
          {historyError && <li className="p-2 text-sm text-danger">{historyError}</li>}
          {!threads.length && !historyError && <li className="p-2 text-sm text-[color:var(--color-text-muted)]">No conversations yet.</li>}
          {threads.map((t) => (
            <li key={t.id} className="flex items-center gap-1 rounded-lg hover:bg-[color:var(--color-input-bg)]">
              <button className="flex-1 min-w-0 text-left p-2" onClick={() => openThread(t.id)}>
                <span className="block truncate text-sm font-medium">{t.title}</span>
                <span className="text-xs text-[color:var(--color-text-muted)]">{new Date(t.updatedAt).toLocaleString('en-NG')}</span>
              </button>
              <button className="p-2 text-[color:var(--color-text-muted)] hover:text-danger" onClick={() => remove(t.id)} aria-label={`Delete ${t.title}`}>
                <Trash2 size={16} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <>
          <div className="flex-1 overflow-y-auto scrollbar-thin p-3 space-y-3" role="log" aria-live="polite">
            {!chat.messages.length && !chat.busy && (
              <div className="space-y-2">
                <p className="text-sm">Hello. How can we help you today?</p>
                {STARTERS.map((s) => (
                  <button key={s} onClick={() => submit(s)} className="block card px-3 py-2 text-sm text-left hover:bg-[color:var(--color-input-bg)]">
                    {s}
                  </button>
                ))}
              </div>
            )}
            {chat.messages.map((m, i) => {
              const last = i === chat.messages.length - 1;
              return (
                <div key={`${chat.threadId}-${i}`} className={cn('flex flex-col gap-2', m.role === 'user' ? 'items-end' : 'items-start')}>
                  {m.content && (
                    <div
                      className={cn(
                        'max-w-[85%] rounded-2xl px-3 py-2 text-sm break-words space-y-2 [&_ul]:list-disc [&_ul]:pl-4 [&_ol]:list-decimal [&_ol]:pl-4',
                        m.role === 'user' ? 'bg-primary text-white whitespace-pre-wrap' : 'bg-[color:var(--color-input-bg)]',
                      )}
                    >
                      {/* No links or images: a reply must not send anything off this page. */}
                      {m.role === 'user' ? m.content : <ReactMarkdown disallowedElements={['a', 'img']} unwrapDisallowed>{m.content}</ReactMarkdown>}
                    </div>
                  )}
                  {m.transfers?.map((t, n) => <TransferCard key={n} proposal={t} />)}
                  {m.game && <SavingsGame
                      questions={m.game}
                      threadId={chat.threadId}
                      // On a phone the chat covers the page, so get out of the way of the form it opens.
                      onStart={() => window.matchMedia('(max-width: 639px)').matches && onClose()}
                    />}
                  {last && !chat.busy && m.questions?.flatMap((q) => q.options).map((o) => (
                    <button key={o.label} onClick={() => submit(o.label)} className="card px-3 py-1.5 text-sm hover:bg-[color:var(--color-input-bg)]">
                      {o.label}
                    </button>
                  ))}
                </div>
              );
            })}
            {chat.busy && <p className="text-xs text-[color:var(--color-text-muted)] animate-pulse">{chat.step || 'Working'}…</p>}
            {chat.error && <p role="alert" className="text-sm text-danger">{chat.error}</p>}
            <div ref={end} />
          </div>

          <form
            className="flex items-end gap-2 p-2 border-t border-[color:var(--color-border)]"
            onSubmit={(e) => {
              e.preventDefault();
              submit(draft);
            }}
          >
            <textarea
              className="input-base resize-none"
              rows={2}
              maxLength={4000}
              placeholder="Type your message"
              aria-label="Message"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                  e.preventDefault();
                  submit(draft);
                }
              }}
            />
            <button type="submit" disabled={chat.busy || !draft.trim()} aria-label="Send" className="p-3 rounded-lg bg-accent text-accent-foreground disabled:opacity-40">
              <Send size={18} />
            </button>
          </form>
        </>
      )}
    </section>
  );
}
