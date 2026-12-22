export const FECHA_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

/** The hostal's calendar day (Argentina) as `YYYY-MM-DD`. */
export function hoy(now: Date = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Argentina/Cordoba',
  }).format(now);
}

/** True for a real calendar date written as `YYYY-MM-DD` ("2026-02-30" is not). */
export function isFechaValida(value: unknown): value is string {
  if (typeof value !== 'string' || !FECHA_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

/** `YYYY-MM-DD` stored as midnight UTC, so the day never shifts with time zones. */
export function fechaToDate(value: string): Date {
  return new Date(`${value}T00:00:00.000Z`);
}

/** A stored date (midnight UTC) back to `YYYY-MM-DD`. */
export function dateToFecha(date: Date): string {
  return date.toISOString().slice(0, 10);
}
