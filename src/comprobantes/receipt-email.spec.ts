import { buildReceiptEmail } from './receipt-email';

describe('buildReceiptEmail', () => {
  it('builds the payment receipt subject and body', () => {
    const email = buildReceiptEmail({
      tipo: 'pago',
      cliente: 'Ana Pérez',
      periodo: 'Marzo 2026',
    });

    expect(email.subject).toBe(
      'Hostal Mayelewoo – Comprobante de pago Marzo 2026 – Ana Pérez',
    );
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

    expect(email.subject).toBe(
      'Hostal Mayelewoo – Comprobante de servicios Abril 2026 – Luis',
    );
    expect(email.text).toContain(
      'Adjuntamos su comprobante de servicios correspondiente al período Abril 2026.',
    );
  });

  it('builds an HTML body with the same content as the text body', () => {
    const email = buildReceiptEmail({
      tipo: 'pago',
      cliente: 'Ana Pérez',
      periodo: 'Marzo 2026',
    });

    expect(email.html).toContain('<!DOCTYPE html>');
    expect(email.html).toContain('Hostal Mayelewoo');
    expect(email.html).toContain('Ana Pérez');
    expect(email.html).toContain(
      'Adjuntamos su comprobante de pago correspondiente al período <strong>Marzo 2026</strong>.',
    );
  });

  it('escapes HTML in the client and period inside the HTML body', () => {
    const email = buildReceiptEmail({
      tipo: 'pago',
      cliente: '<script>alert("x")</script>',
      periodo: 'Marzo & Abril',
    });

    expect(email.html).not.toContain('<script>');
    expect(email.html).toContain(
      '&lt;script&gt;alert(&quot;x&quot;)&lt;/script&gt;',
    );
    expect(email.html).toContain('Marzo &amp; Abril');
  });
});
