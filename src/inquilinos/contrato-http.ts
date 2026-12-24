import {
  ArgumentsHost,
  BadRequestException,
  Catch,
  ExceptionFilter,
  PayloadTooLargeException,
  StreamableFile,
} from '@nestjs/common';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import type { ContratoPdf } from './inquilinos.service';

/** SPEC 17: contract PDFs up to 10 MB. */
export const MAX_CONTRATO_BYTES = 10 * 1024 * 1024;

const PDF_SIGNATURE = Buffer.from('%PDF-');

/** Fields of the multer memory-storage file the contract upload uses. */
export interface ContratoSubido {
  mimetype: string;
  buffer: Buffer;
}

/** Multer reports an oversized file as 413 «File too large»; the contract keeps the 413 with its own message. */
@Catch(PayloadTooLargeException)
export class ContratoTooLargeFilter implements ExceptionFilter {
  private readonly fallback = new AllExceptionsFilter();

  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    this.fallback.catch(
      new PayloadTooLargeException('El contrato no puede superar los 10 MB'),
      host,
    );
  }
}

/** The uploaded bytes when they are a PDF: `application/pdf` and the `%PDF-` signature. */
export function checkContratoPdf(file?: ContratoSubido): Buffer {
  if (!file) throw new BadRequestException('Falta el archivo del contrato');
  const firma = file.buffer.subarray(0, PDF_SIGNATURE.length);
  if (file.mimetype !== 'application/pdf' || !firma.equals(PDF_SIGNATURE)) {
    throw new BadRequestException('El contrato debe ser un PDF');
  }
  return file.buffer;
}

/** The PDF response of both contract downloads (add `Cache-Control: no-store` on the route). */
export const contratoResponse = ({ pdf, nombre }: ContratoPdf) =>
  new StreamableFile(pdf, {
    type: 'application/pdf',
    disposition: `inline; filename="${nombre}"`,
  });
