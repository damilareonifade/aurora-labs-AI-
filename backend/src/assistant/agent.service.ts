/**
 * The agent loop:
 *
 *   model -> tools -> model -> ... -> end
 *                        \-> give up (too many rounds)
 *
 * The caller's identity (ToolContext) goes straight to the dispatcher and is never part
 * of anything the model writes.
 */
import { Inject, Injectable, Logger } from '@nestjs/common';
import { Conversation, HistoryMessage, LLM_BACKEND, LlmBackend, ToolResult, TurnEnd } from './llm/llm-backend';
import { ASK_USER, Question, questionsAsProse } from './tools/ask-user';
import { executeTool } from './tools/dispatcher';
import { SavingsGame, Tool, ToolContext, TransferProposal } from './tools/registry';

export const MAX_TOOL_ROUNDS = 8;
const MAX_RESULT_CHARS = 20_000;

const STOP_MESSAGES: Partial<Record<TurnEnd['stop'], string>> = {
  refusal: "I can't help with that request.",
  truncated: 'My answer was cut off because it grew too long. Try asking for less at once.',
  error: 'Something went wrong while generating the answer. Please try again.',
};
const EXHAUSTED = 'I ran out of steps before finishing. Please ask for a smaller part of this.';

export type AgentEvent =
  | { type: 'token'; data: { text: string } }
  | { type: 'step'; data: { id: number; tool: string; label: string; status: 'running' | 'done' | 'failed' } }
  | { type: 'question'; data: { questions: Question[] } }
  | { type: 'transfer'; data: TransferProposal }
  | { type: 'game'; data: SavingsGame }
  | { type: 'error'; data: { message: string } };

export interface AgentTurn {
  system: string[];
  history: HistoryMessage[];
  tools: Tool[]; // only these can run
  ctx: ToolContext;
  signal?: AbortSignal;
}

/** Tool rows as the text the model reads, capped so one tool cannot flood the context. */
export function resultContent(rows: object[]): string {
  const kept: string[] = [];
  let size = 0;
  for (const row of rows) {
    const line = JSON.stringify(row);
    if (size + line.length > MAX_RESULT_CHARS) {
      kept.push(`[${rows.length - kept.length} more rows omitted; narrow the filters]`);
      break;
    }
    kept.push(line);
    size += line.length;
  }
  return kept.length ? kept.join('\n') : 'No records found.';
}

@Injectable()
export class AgentService {
  private readonly logger = new Logger(AgentService.name);

  constructor(@Inject(LLM_BACKEND) private readonly backend: LlmBackend) {}

  async *run({ system, history, tools, ctx, signal }: AgentTurn): AsyncGenerator<AgentEvent> {
    const conversation: Conversation = this.backend.start(system, history, tools.map((t) => t.definition));
    const byName = new Map(tools.map((t) => [t.definition.name, t]));
    const doneWrites = new Set<string>();
    let step = 0;
    let tail = ''; // last character sent, to separate text from different rounds
    const gap = () => (tail ? '\n\n' : '');
    const token = (text: string): AgentEvent => {
      tail = text.slice(-1) || tail;
      return { type: 'token', data: { text } };
    };

    for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
      const turn = conversation.nextTurn(signal);
      let first = true;
      let item = await turn.next();
      while (item.done === false) {
        if (first && tail && !/\s/.test(tail)) yield token('\n\n');
        first = false;
        yield token(item.value);
        item = await turn.next();
      }
      const end: TurnEnd = item.value;

      const stopMessage = STOP_MESSAGES[end.stop];
      if (stopMessage) yield token(gap() + stopMessage);
      if (stopMessage || !end.toolCalls.length) return;

      // ask_user ends the turn, so nothing else in the same batch may run: a write
      // must not happen while we are still asking the user about it.
      const asking = end.toolCalls.some((c) => c.name === ASK_USER);
      const results: ToolResult[] = [];
      const skip = (callId: string, why: string) =>
        results.push({ callId, content: `Not run: ${why}`, isError: true });

      for (const call of end.toolCalls) {
        if (asking && call.name !== ASK_USER) {
          skip(call.id, "waiting for the user's answer.");
          continue;
        }
        // Not just hidden: a tool that was not offered is never run.
        const tool = byName.get(call.name);
        if (!tool) {
          skip(call.id, 'that tool is not available here.');
          continue;
        }
        const signature = JSON.stringify([call.name, call.args]);
        if (tool.mutating && doneWrites.has(signature)) {
          skip(call.id, 'this exact change was already made.');
          continue;
        }

        const info = { id: ++step, tool: call.name, label: tool.label };
        yield { type: 'step', data: { ...info, status: 'running' } };
        const { rows, failed, questions, transfer, game } = await executeTool(tool, call.args, ctx, this.logger);
        yield { type: 'step', data: { ...info, status: failed ? 'failed' : 'done' } };

        if (questions) {
          yield token(gap() + questionsAsProse(questions));
          yield { type: 'question', data: { questions } };
          return;
        }
        if (transfer) yield { type: 'transfer', data: transfer };
        if (game) yield { type: 'game', data: game };
        if (tool.mutating && !failed) doneWrites.add(signature);
        results.push({ callId: call.id, content: resultContent(rows), isError: failed });
      }
      conversation.addToolResults(results);
    }

    this.logger.warn(`hit MAX_TOOL_ROUNDS=${MAX_TOOL_ROUNDS}`);
    yield token(gap() + EXHAUSTED);
  }
}
