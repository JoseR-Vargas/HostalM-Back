export const RECEIPT_TYPES = ['pago', 'servicios'] as const;
export type ReceiptType = (typeof RECEIPT_TYPES)[number];

export interface ReceiptEmailInput {
  tipo: ReceiptType;
  cliente: string;
  periodo: string;
}

export interface ReceiptEmailContent {
  subject: string;
  text: string;
  html: string;
}

const HOSTEL_NAME = 'Hostal Mayelewoo';

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};

/** Client and period come from the form, so they must never be rendered as markup. */
function escapeHtml(value: string): string {
  return value.replace(/[&<>"']/g, (char) => HTML_ESCAPES[char]);
}

function buildHtml({ tipo, cliente, periodo }: ReceiptEmailInput): string {
  const client = escapeHtml(cliente);
  const period = escapeHtml(periodo);
  return `<!DOCTYPE html>
<html lang="es">
  <body style="margin:0;padding:24px;background:#f4f4f5;font-family:Arial,Helvetica,sans-serif;color:#1f2937;">
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:8px;">
      <tr>
        <td style="padding:20px 24px;border-bottom:1px solid #e5e7eb;">
          <h1 style="margin:0;font-size:20px;">${HOSTEL_NAME}</h1>
        </td>
      </tr>
      <tr>
        <td style="padding:24px;font-size:15px;line-height:1.5;">
          <p style="margin:0 0 16px;">Hola, ${client}:</p>
          <p style="margin:0 0 16px;">Adjuntamos su comprobante de ${tipo} correspondiente al período <strong>${period}</strong>.</p>
          <p style="margin:0 0 16px;">El comprobante va adjunto en PDF. Si tiene alguna consulta, puede responder este correo.</p>
          <p style="margin:0;">Saludos,<br />${HOSTEL_NAME}</p>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

/** Fixed subject plus plain-text and HTML bodies for a receipt email, by receipt type. */
export function buildReceiptEmail(
  input: ReceiptEmailInput,
): ReceiptEmailContent {
  const { tipo, cliente, periodo } = input;
  return {
    subject: `${HOSTEL_NAME} – Comprobante de ${tipo} ${periodo} – ${cliente}`,
    text: [
      `Hola, ${cliente}:`,
      '',
      `Adjuntamos su comprobante de ${tipo} correspondiente al período ${periodo}.`,
      '',
      'El comprobante va adjunto en PDF. Si tiene alguna consulta, puede responder este correo.',
      '',
      'Saludos,',
      HOSTEL_NAME,
    ].join('\n'),
    html: buildHtml(input),
  };
}
