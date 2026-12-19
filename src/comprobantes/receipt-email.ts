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
}

/** Fixed subject and plain-text body for a receipt email, by receipt type. */
export function buildReceiptEmail({
  tipo,
  cliente,
  periodo,
}: ReceiptEmailInput): ReceiptEmailContent {
  return {
    subject: `Comprobante de ${tipo} – ${cliente} – ${periodo}`,
    text: [
      'Hola,',
      '',
      `Adjuntamos su comprobante de ${tipo} correspondiente al período ${periodo}.`,
      '',
      'Saludos,',
      'Hostal Mayelewoo',
    ].join('\n'),
  };
}
