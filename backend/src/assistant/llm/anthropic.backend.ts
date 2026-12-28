/** Claude, through the official Anthropic SDK. */
import Anthropic from '@anthropic-ai/sdk';
import { Injectable } from '@nestjs/common';
import {
  Conversation, HistoryMessage, LlmBackend, Stop, ToolDefinition, ToolResult, TurnEnd,
} from './llm-backend';

const FALLBACK_BETA = 'server-side-fallback-2026-07-01';
const MAX_OUTPUT_TOKENS = 16000;

// Not every model accepts these: Claude Haiku 4.5, for one, rejects both.
const TAKES_EFFORT = /^claude-(opus|sonnet|fable|mythos)-[5-9]|^claude-haiku-5/;
const TAKES_DEFAULT_FALLBACKS = /^claude-(fable-5-[12]|opus-5|sonnet-5-[56])/;

const STOPS: Record<string, Stop> = {
  end_turn: 'end',
  stop_sequence: 'end',
  tool_use: 'tool_use',
  refusal: 'refusal',
  max_tokens: 'truncated',
  model_context_window_exceeded: 'truncated',
};

class AnthropicConversation implements Conversation {
  private readonly system: Anthropic.Beta.BetaTextBlockParam[];
  private readonly messages: Anthropic.Beta.BetaMessageParam[];

  constructor(
    private readonly client: Anthropic,
    system: string[],
    history: HistoryMessage[],
    private readonly tools: ToolDefinition[],
  ) {
    const [stable, ...rest] = system;
    this.system = [
      { type: 'text', text: stable, cache_control: { type: 'ephemeral' } },
      ...rest.map((text) => ({ type: 'text' as const, text })),
    ];
    this.messages = history.map((m) => ({ role: m.role, content: m.content }));
  }

  async *nextTurn(signal?: AbortSignal): AsyncGenerator<string, TurnEnd> {
    const model = process.env.CLAUDE_MODEL || 'claude-opus-5-6';
    const fallbacks = process.env.CLAUDE_FALLBACKS !== 'false' && TAKES_DEFAULT_FALLBACKS.test(model);
    const stream = this.client.beta.messages.stream(
      {
        model,
        max_tokens: MAX_OUTPUT_TOKENS,
        ...(TAKES_EFFORT.test(model) ? { output_config: { effort: 'medium' as const } } : {}),
        system: this.system,
        tools: this.tools,
        messages: this.messages,
        cache_control: { type: 'ephemeral' }, // also cache the growing conversation
        ...(fallbacks ? { betas: [FALLBACK_BETA], fallbacks: 'default' as const } : {}),
      },
      { signal },
    );
    for await (const event of stream) {
      if (event.type === 'content_block_delta' && event.delta.type === 'text_delta') {
        yield event.delta.text;
      }
    }
    const message = await stream.finalMessage();

    // The whole content goes back unchanged: thinking blocks must be preserved.
    this.messages.push({ role: 'assistant', content: message.content });
    const stop = STOPS[message.stop_reason ?? ''] ?? 'error';
    // Tool calls from any other stop may be incomplete.
    const toolCalls =
      stop === 'tool_use'
        ? message.content.flatMap((b) =>
            b.type === 'tool_use' ? [{ id: b.id, name: b.name, args: b.input }] : [],
          )
        : [];
    return { stop, toolCalls };
  }

  addToolResults(results: ToolResult[]): void {
    // All results of a turn go in ONE user message.
    this.messages.push({
      role: 'user',
      content: results.map((r) => ({
        type: 'tool_result' as const,
        tool_use_id: r.callId,
        content: r.content,
        is_error: r.isError,
      })),
    });
  }
}

@Injectable()
export class AnthropicBackend implements LlmBackend {
  private client: Anthropic | null = null;

  start(system: string[], history: HistoryMessage[], tools: ToolDefinition[]): Conversation {
    // Created on first use, so a missing key cannot stop the banking API from starting.
    this.client ??= new Anthropic();
    return new AnthropicConversation(this.client, system, history, tools);
  }
}
