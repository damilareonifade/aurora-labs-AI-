import { useEffect, useRef, useState } from 'react';
import {
  ChatEvent, ChatQuestion, TransferProposal, getThread, listThreads, streamChat,
} from '@/lib/assistantApi';
import type { QuizQuestion } from '@/lib/financeApi';

export interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
  questions?: ChatQuestion[];
  transfers?: TransferProposal[];
  game?: QuizQuestion[];
}

/** The open conversation. On first use it resumes the most recent one. */
export function useChat() {
  const [threadId, setThreadId] = useState<string>();
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [step, setStep] = useState('');
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const abort = useRef<AbortController>();

  const open = async (id?: string) => {
    abort.current?.abort();
    setError('');
    setStep('');
    setThreadId(id);
    setMessages([]);
    setBusy(!!id);
    if (!id) return;
    const request = (abort.current = new AbortController());
    try {
      const thread = await getThread(id);
      if (!request.signal.aborted) setMessages(thread.messages);
    } catch (err) {
      if (!request.signal.aborted) setError((err as Error).message);
    }
    if (!request.signal.aborted) setBusy(false);
  };

  useEffect(() => {
    let current = true;
    listThreads()
      .then((threads) => { if (current) open(threads[0]?.id); })
      .catch((err: Error) => {
        if (!current) return;
        setError(err.message);
        setBusy(false);
      });
    return () => {
      current = false;
      abort.current?.abort(); // also on sign-out, which unmounts the chat
    };
  }, []);

  const send = async (text: string) => {
    const message = text.trim();
    if (!message || busy) return;
    const request = (abort.current = new AbortController());
    setError('');
    setBusy(true);
    setMessages((all) => [...all, { role: 'user', content: message }, { role: 'assistant', content: '' }]);
    const update = (change: (reply: ChatMessage) => Partial<ChatMessage>) =>
      setMessages((all) => [...all.slice(0, -1), { ...all[all.length - 1], ...change(all[all.length - 1]) }]);

    const onEvent = (event: ChatEvent) => {
      if (request.signal.aborted) return;
      if (event.type === 'thread') setThreadId(event.data.threadId);
      else if (event.type === 'token') update((r) => ({ content: r.content + event.data.text }));
      else if (event.type === 'step') setStep(event.data.status === 'running' ? event.data.label : '');
      else if (event.type === 'question') update(() => ({ questions: event.data.questions }));
      else if (event.type === 'transfer') update((r) => ({ transfers: [...(r.transfers ?? []), event.data] }));
      else if (event.type === 'game') update(() => ({ game: event.data.questions }));
      else if (event.type === 'error') setError(event.data.message);
    };

    try {
      await streamChat({ message, threadId }, onEvent, request.signal);
    } catch (err) {
      if (!request.signal.aborted) setError((err as Error).message);
    }
    if (request.signal.aborted) return;
    setStep('');
    setBusy(false);
  };

  return { threadId, messages, step, busy, error, open, send };
}
