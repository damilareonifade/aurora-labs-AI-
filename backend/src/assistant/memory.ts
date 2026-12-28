/** Keep the newest history that fits the token budget. */
import { HistoryMessage } from './llm/llm-backend';

const estimateTokens = (text: string) => Math.floor(text.length / 4) + 1; // rough: it only decides where to cut

export function trimHistory(messages: HistoryMessage[], maxTokens: number): HistoryMessage[] {
  const kept: HistoryMessage[] = [];
  let used = 0;
  for (let i = messages.length - 1; i >= 0; i--) {
    used += estimateTokens(messages[i].content);
    if (used > maxTokens) break;
    kept.unshift({ role: messages[i].role, content: messages[i].content });
  }
  while (kept.length && kept[0].role !== 'user') kept.shift();
  return kept;
}
