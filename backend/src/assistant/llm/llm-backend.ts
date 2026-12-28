/**
 * The provider interface. A backend only knows how to run ONE model turn and how to
 * record tool results in its own message format. The tool loop lives once, in
 * agent.service.ts, so providers cannot drift apart in behaviour.
 */
export type Stop = 'end' | 'tool_use' | 'truncated' | 'refusal' | 'error';

export interface ToolCall {
  id: string;
  name: string;
  args: unknown;
}

export interface ToolResult {
  callId: string;
  content: string;
  isError: boolean;
}

export interface TurnEnd {
  stop: Stop;
  toolCalls: ToolCall[];
}

export interface ToolDefinition {
  name: string;
  description: string;
  input_schema: { type: 'object'; properties: Record<string, unknown>; required?: string[] };
}

export interface HistoryMessage {
  role: 'user' | 'assistant';
  content: string;
}

export interface Conversation {
  /** Yields text as it streams, then returns how the turn ended. */
  nextTurn(signal?: AbortSignal): AsyncGenerator<string, TurnEnd>;
  /** Answers every tool call of the last turn. */
  addToolResults(results: ToolResult[]): void;
}

export interface LlmBackend {
  /** system: [stable part, changing part]. history ends with the user's new message. */
  start(system: string[], history: HistoryMessage[], tools: ToolDefinition[]): Conversation;
}

export const LLM_BACKEND = Symbol('LLM_BACKEND');
