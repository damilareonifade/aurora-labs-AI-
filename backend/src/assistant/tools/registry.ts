/**
 * The tool registry's building blocks.
 *
 * A tool is ONE entry: the schema the model sees, the handler (which validates what the
 * model sends) and how it behaves. Entries are collected in catalog.ts.
 *
 * Security invariant: userId reaches a handler only through ToolContext, which the
 * server fills from the JWT. It is never part of a tool's input schema, so the model
 * cannot supply or override it.
 */
import { ToolDefinition } from '../llm/llm-backend';
import { quizQuestions } from '../../savings/quiz';
import { Question } from './ask-user';

/** The savings game, as the chat shows it. */
export type SavingsGame = { questions: ReturnType<typeof quizQuestions> };

export interface ToolContext {
  userId: number;
  threadId?: string; // the conversation this turn belongs to
}

/** A transfer the customer still has to confirm. Preparing it moves no money. */
export interface TransferProposal {
  recipient: string;
  recipientEmail: string; // masked
  amount: number; // whole naira, what POST /wallet/transfer takes
  amountFormatted: string;
}

export type ToolOutput =
  | object[]
  | { questions: Question[] }
  | { rows: object[]; transfer: TransferProposal }
  | { rows: object[]; game: SavingsGame };

export interface Tool {
  definition: ToolDefinition;
  label: string; // shown in the UI while the tool runs
  mutating?: boolean; // changes something; never repeated within a turn
  run(ctx: ToolContext, args: unknown): Promise<ToolOutput>;
}

/** An error whose message is safe and useful for the model to read. */
export class ToolInputError extends Error {}
