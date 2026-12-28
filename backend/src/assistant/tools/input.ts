/**
 * Validates what the model sends a tool. Bad values fail and are never silently changed
 * or dropped: a total computed without the date filter would be a wrong total.
 */
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { ToolInputError } from './registry';

export function parseInput<T extends object>(cls: new () => T, args: unknown): T {
  if (typeof args !== 'object' || args === null || Array.isArray(args)) {
    throw new ToolInputError('input must be a JSON object');
  }
  // Models send "" for a field they are leaving out.
  const given = Object.fromEntries(Object.entries(args).filter(([, v]) => v !== '' && v !== null));
  const input = plainToInstance(cls, given);
  const errors = validateSync(input, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length) {
    throw new ToolInputError(
      errors.slice(0, 3).flatMap((e) => Object.values(e.constraints ?? {})).join('; '),
    );
  }
  return input;
}
