import { Transform } from 'class-transformer';
import {
  Allow,
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsEmail,
  IsIn,
  IsNotEmpty,
  IsString,
} from 'class-validator';
import { RECEIPT_TYPES, type ReceiptType } from '../receipt-email';

/**
 * Multipart sends a repeated field as an array and a single field as a string.
 * Normalizes both to a trimmed list without empty values or case-insensitive duplicates.
 */
export function normalizeRecipients(value: unknown): unknown {
  if (value === undefined || value === null) return [];
  const list: unknown[] = Array.isArray(value) ? value : [value];
  if (!list.every((item): item is string => typeof item === 'string')) {
    return value;
  }

  const seen = new Set<string>();
  const result: string[] = [];
  for (const raw of list) {
    const email = raw.trim();
    const key = email.toLowerCase();
    if (email === '' || seen.has(key)) continue;
    seen.add(key);
    result.push(email);
  }
  return result;
}

export class EnviarComprobanteDto {
  @IsIn(RECEIPT_TYPES, { message: 'Tipo debe ser "pago" o "servicios"' })
  tipo: ReceiptType;

  @Transform(({ value }) => normalizeRecipients(value))
  @IsArray({ message: 'Destinatarios debe ser una lista de emails' })
  @ArrayMinSize(1, { message: 'Se requiere al menos un destinatario' })
  @ArrayMaxSize(2, { message: 'Se permiten como máximo 2 destinatarios' })
  @IsEmail(
    {},
    { each: true, message: 'Cada destinatario debe ser un email válido' },
  )
  destinatarios: string[];

  @IsString()
  @IsNotEmpty({ message: 'Cliente es requerido' })
  cliente: string;

  @IsString()
  @IsNotEmpty({ message: 'Periodo es requerido' })
  periodo: string;

  /**
   * SPEC 19: the stay chosen in the search box. Optional and never a 400: the service ignores a
   * value that is not a current stay, and the email goes out anyway.
   */
  @Allow()
  inquilinoId?: unknown;
}
