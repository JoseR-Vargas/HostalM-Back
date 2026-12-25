import { GridFSBucket, ObjectId } from 'mongodb';
import type { Connection, Types } from 'mongoose';
import type { ReceiptType } from './receipt-email';

/** GridFS bucket of the receipt PDFs sent to tenants (SPEC 19). */
export const COMPROBANTES_BUCKET = 'comprobantes';

const PDF_CONTENT_TYPE = 'application/pdf';

type Id = Types.ObjectId | ObjectId;

/** Name and metadata of a stored receipt file. */
export interface ArchivoComprobante {
  nombreArchivo: string;
  inquilino: Id;
  tipo: ReceiptType;
}

// Same pattern as the contratos bucket (SPEC 17): the caller passes a model's connection.
const bucket = (connection: Connection) =>
  new GridFSBucket(connection.db as never, { bucketName: COMPROBANTES_BUCKET });

const asObjectId = (fileId: Id) => new ObjectId(String(fileId));

/** Stores the PDF and resolves to its GridFS id. */
export function guardarComprobante(
  connection: Connection,
  pdf: Buffer,
  { nombreArchivo, inquilino, tipo }: ArchivoComprobante,
): Promise<ObjectId> {
  const upload = bucket(connection).openUploadStream(nombreArchivo, {
    contentType: PDF_CONTENT_TYPE,
    metadata: { inquilino, tipo },
  });
  return new Promise<ObjectId>((resolve, reject) => {
    upload.on('error', reject);
    upload.on('finish', () => resolve(upload.id));
    upload.end(pdf);
  });
}

/** The whole PDF (at most 5 MB, SPEC 01), or `null` when the file is not in GridFS. */
export function leerComprobante(
  connection: Connection,
  fileId: Id,
): Promise<Buffer | null> {
  const stream = bucket(connection).openDownloadStream(asObjectId(fileId));
  const chunks: Buffer[] = [];
  return new Promise<Buffer | null>((resolve, reject) => {
    stream.on('data', (chunk: Buffer) => chunks.push(chunk));
    stream.on('end', () => resolve(Buffer.concat(chunks)));
    stream.on('error', (error: Error & { code?: unknown }) => {
      if (error.code === 'ENOENT') resolve(null);
      else reject(error);
    });
  });
}

/** Deletes the PDF; a file that is already gone is not an error (a retried delete finishes). */
export async function borrarComprobante(
  connection: Connection,
  fileId: Id,
): Promise<void> {
  try {
    await bucket(connection).delete(asObjectId(fileId));
  } catch (error) {
    if (error instanceof Error && error.message.startsWith('File not found')) {
      return;
    }
    throw error;
  }
}
