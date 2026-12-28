import 'reflect-metadata';
import { test } from 'node:test';
import * as assert from 'node:assert';
import { AgentEvent, AgentService, MAX_TOOL_ROUNDS } from '../src/assistant/agent.service';
import { LlmBackend, ToolResult, TurnEnd } from '../src/assistant/llm/llm-backend';
import { splitText } from '../src/knowledge/chunk';
import { trimHistory } from '../src/assistant/memory';
import { redact, redactForLog, redactSecrets } from '../src/assistant/safety/pii';
import { ToolCatalog } from '../src/assistant/tools/catalog';
import { lagosDay, naira } from '../src/assistant/tools/format';
import { parseInput } from '../src/assistant/tools/input';
import { TransactionsInput } from '../src/assistant/tools/inputs';
import { Tool } from '../src/assistant/tools/registry';

/** A model that plays back scripted turns and remembers the tool results it was given. */
function fake(turns: TurnEnd[]) {
  const results: ToolResult[][] = [];
  const backend: LlmBackend = {
    start: () => ({
      async *nextTurn() {
        const turn = turns.shift() ?? { stop: 'end' as const, toolCalls: [] };
        if (turn.stop === 'end') yield 'done';
        return turn;
      },
      addToolResults: (r) => void results.push(r),
    }),
  };
  return { agent: new AgentService(backend), results };
}

async function collect(agent: AgentService, tools: Tool[]): Promise<AgentEvent[]> {
  const events: AgentEvent[] = [];
  for await (const e of agent.run({ system: ['s'], history: [], tools, ctx: { userId: 7 } })) events.push(e);
  return events;
}

const calls = (...names: string[]): TurnEnd => ({
  stop: 'tool_use',
  toolCalls: names.map((name, i) => ({ id: `${name}-${i}`, name, args: {} })),
});

function spy(name: string, extra: Partial<Tool> = {}) {
  const seen: number[] = [];
  const tool: Tool = {
    label: name,
    definition: { name, description: '', input_schema: { type: 'object', properties: {} } },
    run: async (ctx) => (seen.push(ctx.userId), [{ ok: true }]),
    ...extra,
  };
  return { tool, seen };
}

test('runs a tool as the signed-in user and returns its rows to the model', async () => {
  const { agent, results } = fake([calls('read')]);
  const read = spy('read');
  const events = await collect(agent, [read.tool]);
  assert.deepStrictEqual(read.seen, [7]);
  assert.strictEqual(results[0][0].content, '{"ok":true}');
  assert.deepStrictEqual(events.map((e) => e.type), ['step', 'step', 'token']);
});

test('never runs a tool that was not offered, or repeats a write', async () => {
  const { agent, results } = fake([calls('transfer'), calls('write', 'write')]);
  const write = spy('write', { mutating: true });
  await collect(agent, [write.tool]);
  assert.strictEqual(results[0][0].isError, true);
  assert.strictEqual(write.seen.length, 1);
});

test('asking the user ends the turn and blocks other calls in the batch', async () => {
  const { agent } = fake([calls('write', 'ask_user')]);
  const write = spy('write', { mutating: true });
  const ask = spy('ask_user', {
    run: async () => ({ questions: [{ question: 'Which?', multiSelect: false, options: [] }] }),
  });
  const events = await collect(agent, [write.tool, ask.tool]);
  assert.strictEqual(write.seen.length, 0);
  assert.strictEqual(events.at(-1).type, 'question');
});

test('gives up after too many rounds', async () => {
  const { agent } = fake(Array.from({ length: 20 }, () => calls('read')));
  const read = spy('read');
  await collect(agent, [read.tool]);
  assert.strictEqual(read.seen.length, MAX_TOOL_ROUNDS);
});

test('redaction', () => {
  assert.strictEqual(redactSecrets('card 4111 1111 1111 1111'), 'card [card number removed]');
  assert.strictEqual(redactSecrets('my BVN is 22123456789'), 'my BVN is [ID number removed]');
  assert.strictEqual(redactSecrets('pin: 1234'), 'pin: [secret removed]');
  assert.strictEqual(redactSecrets('send to 1234567890'), 'send to 1234567890');
  assert.strictEqual(redact('call 08012345678 or a@b.com'), 'call [phone removed] or [email removed]');
  assert.strictEqual(redactForLog('to 1234567890'), 'to ******7890');
  const reference = '3f2b8c1a-1111-4222-8333-123456789012';
  assert.strictEqual(redact(reference), reference);
});

test('tool input is validated, not silently dropped', () => {
  assert.strictEqual(parseInput(TransactionsInput, { type: '', limit: 5 }).limit, 5);
  assert.throws(() => parseInput(TransactionsInput, { from_date: 'last week' }), /YYYY-MM-DD/);
  assert.throws(() => parseInput(TransactionsInput, { userId: 2 }), /userId/);
  assert.throws(() => lagosDay('2026-02-30'), /real date/);
  assert.strictEqual(lagosDay('2026-03-01').toISOString(), '2026-02-28T23:00:00.000Z');
  assert.strictEqual(naira('150050'), '₦1,500.50');
});

test('no tool lets the model choose the user', () => {
  for (const tool of new ToolCatalog(null, null, null, null, null, null, null).tools) {
    assert.ok(!/user_?id/i.test(JSON.stringify(tool.definition.input_schema)), tool.definition.name);
  }
});

test('a prepared transfer reaches the app as a card', async () => {
  const { agent, results } = fake([calls('prepare')]);
  const transfer = { recipient: '1234567890', recipientEmail: 'ab***@x.com', amount: 5, amountFormatted: '₦5.00' };
  const prepare = spy('prepare', { run: async () => ({ rows: [{ status: 'NOT SENT' }], transfer }) });
  const events = await collect(agent, [prepare.tool]);
  assert.deepStrictEqual(events.find((e) => e.type === 'transfer').data, transfer);
  assert.match(results[0][0].content, /NOT SENT/);
});

test('history is cut from the oldest end and starts with the customer', () => {
  const messages = [
    { role: 'user' as const, content: 'a'.repeat(400) },
    { role: 'assistant' as const, content: 'b' },
    { role: 'user' as const, content: 'c' },
  ];
  assert.deepStrictEqual(trimHistory(messages, 10).map((m) => m.content), ['c']);
});

test('documents are split into overlapping chunks that cover all the text', () => {
  const words = Array.from({ length: 400 }, (_, i) => `word${i}`).join(' ');
  const chunks = splitText(words, 200, 40);
  assert.ok(chunks.every((c) => c.length <= 200));
  for (let i = 0; i < 400; i++) assert.ok(chunks.some((c) => ` ${c} `.includes(` word${i} `)), `word${i}`);
  assert.deepStrictEqual(splitText('  '), []);
});
