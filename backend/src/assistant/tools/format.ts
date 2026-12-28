/** Amounts and dates as the model should quote them, so it never converts kobo itself. */
import { ToolInputError } from './registry';

const NGN = new Intl.NumberFormat('en-NG', { style: 'currency', currency: 'NGN' });

export function naira(kobo: number | string): string {
  return NGN.format(Number(kobo) / 100);
}

const LAGOS = new Intl.DateTimeFormat('en-GB', {
  timeZone: 'Africa/Lagos', dateStyle: 'medium', timeStyle: 'short',
});

export function lagosTime(date: Date): string {
  return LAGOS.format(date);
}

/** The instants a Lagos calendar day starts and ends. Lagos is UTC+1 all year. */
export function lagosDay(day: string, end = false): Date {
  const date = new Date(`${day}T${end ? '23:59:59.999' : '00:00:00.000'}+01:00`);
  // Rejects 2026-02-30, which Date would otherwise roll into March.
  const noon = new Date(`${day}T12:00:00Z`);
  if (Number.isNaN(noon.getTime()) || noon.toISOString().slice(0, 10) !== day) {
    throw new ToolInputError(`${day} is not a real date`);
  }
  return date;
}
