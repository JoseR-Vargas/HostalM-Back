import { fechaToDate, hoy, isFechaValida } from './fechas';

describe('fechas', () => {
  it('hoy is the Argentina calendar day, not the UTC one', () => {
    // 01:00 UTC on the 21st is still 22:00 on the 20th in Argentina (UTC-3).
    expect(hoy(new Date('2026-12-21T01:00:00Z'))).toBe('2026-12-20');
    expect(hoy(new Date('2026-12-21T03:00:00Z'))).toBe('2026-12-21');
  });

  it('accepts only real calendar dates written as YYYY-MM-DD', () => {
    expect(isFechaValida('2024-02-29')).toBe(true);
    expect(isFechaValida('2025-02-29')).toBe(false);
    expect(isFechaValida('2025-13-01')).toBe(false);
    expect(isFechaValida('01/03/2025')).toBe(false);
    expect(isFechaValida(null)).toBe(false);
  });

  it('stores a date as midnight UTC of that day', () => {
    expect(fechaToDate('2025-03-01').toISOString()).toBe(
      '2025-03-01T00:00:00.000Z',
    );
  });
});
