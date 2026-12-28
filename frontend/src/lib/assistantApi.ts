import type { QuizQuestion } from './financeApi';
import { BASE_URL, getToken, handleUnauthorized, request } from './api';

export interface ChatQuestion {
  question: string;
  multiSelect: boolean;
  options: { label: string; description: string }[];
}

export interface TransferProposal {
  recipient: string;
  recipientEmail: string;
  amount: number;
  amountFormatted: string;
}

export interface Thread {
  id: string;
  title: string;
  updatedAt: string;
}

export type ChatEvent =
  | { type: 'thread'; data: { threadId: string } }
  | { type: 'token'; data: { text: string } }
  | { type: 'step'; data: { label: string; status: 'running' | 'done' | 'failed' } }
  | { type: 'question'; data: { questions: ChatQuestion[] } }
  | { type: 'transfer'; data: TransferProposal }
  | { type: 'game'; data: { questions: QuizQuestion[] } }
  | { type: 'error'; data: { message: string } }
  | { type: 'done'; data: Record<string, never> };

export const listThreads = () => request<Thread[]>('/assistant/threads');

export const getThread = (id: string) =>
  request<{ messages: { role: 'user' | 'assistant'; content: string }[] }>(`/assistant/threads/${id}`);

export async function deleteThread(id: string): Promise<void> {
  await request(`/assistant/threads/${id}`, { method: 'DELETE' });
}

/** Sends a message and calls onEvent for each server-sent event of the reply. */
export async function streamChat(
  body: { message: string; threadId?: string },
  onEvent: (event: ChatEvent) => void,
  signal: AbortSignal,
): Promise<void> {
  const res = await fetch(`${BASE_URL}/assistant/chat/stream`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${getToken()}` },
    body: JSON.stringify(body),
    signal,
  });
  if (res.status === 401) handleUnauthorized();
  if (!res.ok || !res.body) {
    const error = await res.json().catch(() => ({}));
    throw new Error(error.message ?? 'The assistant is not available right now.');
  }

  const reader = res.body.pipeThrough(new TextDecoderStream()).getReader();
  let buffer = '';
  let finished = false;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += value;
    const blocks = buffer.split('\n\n');
    buffer = blocks.pop()!; // an event can be split across chunks
    for (const block of blocks) {
      const type = block.match(/^event: (.*)$/m)?.[1];
      const data = block.match(/^data: (.*)$/m)?.[1];
      if (!type || !data) continue;
      if (type === 'done') finished = true;
      onEvent({ type, data: JSON.parse(data) } as ChatEvent);
    }
  }
  if (!finished) throw new Error('The connection dropped before the reply finished.');
}
