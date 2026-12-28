/** Runs one tool. Always returns rows; errors are rows too. */
import { Logger } from '@nestjs/common';
import { redactForLog } from '../safety/pii';
import { Question } from './ask-user';
import { SavingsGame, Tool, ToolContext, ToolInputError, TransferProposal } from './registry';

export async function executeTool(
  tool: Tool,
  args: unknown,
  ctx: ToolContext,
  logger: Logger,
): Promise<{ rows: object[]; failed: boolean; questions?: Question[]; transfer?: TransferProposal; game?: SavingsGame }> {
  const name = tool.definition.name;
  const started = Date.now();
  logger.log(`${name} input=${redactForLog(JSON.stringify(args))}`);
  try {
    const result = await tool.run(ctx, args);
    if ('questions' in result) return { rows: [], failed: false, questions: result.questions };
    if ('transfer' in result || 'game' in result) return { ...result, failed: false };
    logger.log(`${name} returned ${result.length} row(s) in ${Date.now() - started}ms`);
    return { rows: result, failed: !!result[0] && 'error' in result[0] };
  } catch (err) {
    if (err instanceof ToolInputError) {
      // Say what is wrong so the model can correct the call.
      const error = `Invalid input for '${name}' - ${err.message}. Correct it and call again.`;
      return { rows: [{ error }], failed: true };
    }
    logger.error(`tool ${name} crashed`, (err as Error).stack);
    return { rows: [{ error: `'${name}' failed because of a server error.` }], failed: true };
  }
}
