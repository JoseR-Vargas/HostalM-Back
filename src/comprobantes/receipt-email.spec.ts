import { buildReceiptEmail } from './receipt-email';

describe('buildReceiptEmail', () => {
  it('builds the payment receipt subject and body', () => {
    const email = buildReceiptEmail({
      tipo: 'pago',
      cliente: 'Ana Pérez',
      periodo: 'Marzo 2026',
    });

    expect(email.subject).toBe('Comprobante de pago – Ana Pérez – Marzo 2026');
    expect(email.text).toContain(
      'Adjuntamos su comprobante de pago correspondiente al período Marzo 2026.',
    );
    expect(email.text).toContain('Hostal Mayelewoo');
  });

  it('builds the services receipt subject and body', () => {
    const email = buildReceiptEmail({
      tipo: 'servicios',
      cliente: 'Luis',
      periodo: 'Abril 2026',
    });

    expect(email.subject).toBe('Comprobante de servicios – Luis – Abril 2026');
    expect(email.text).toContain(
      'Adjuntamos su comprobante de servicios correspondiente al período Abril 2026.',
    );
  });
});
