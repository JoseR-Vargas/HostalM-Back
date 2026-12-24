import { GridFSBucket, ObjectId } from 'mongodb';
import type { Connection, Types } from 'mongoose';

/** GridFS bucket of the contract PDFs (SPEC 17). */
export const CONTRATOS_BUCKET = 'contratos';

const PDF_CONTENT_TYPE = 'application/pdf';

/** File name of a stay's contract, also used by the download headers. */
export const nombreContrato = (dniNormalizado: string) =>
  `contrato-${dniNormalizado}.pdf`;

// Same pattern as the vouchers bucket; the stay model's connection is used, so callers need no
// extra injection.
const bucket = (connection: Connection) =>
  new GridFSBucket(connection.db as never, { bucketName: CONTRATOS_BUCKET });

const asObjectId = (fileId: Types.ObjectId | ObjectId) =>
  new ObjectId(String(fileId));

/** Stores the PDF and resolves to its GridFS id. */
export function guardarContrato(
  connection: Connection,
  pdf: Buffer,
  dniNormalizado: string,
): Promise<ObjectId> {
  const upload = bucket(connection).openUploadStream(
    nombreContrato(dniNormalizado),
    { contentType: PDF_CONTENT_TYPE },
  );
  return new Promise<ObjectId>((resolve, reject) => {
    upload.on('error', reject);
    upload.on('finish', () => resolve(upload.id));
    upload.end(pdf);
  });
}

/** The whole PDF (at most 10 MB), or `null` when the file is not in GridFS. */
export function leerContrato(
  connection: Connection,
  fileId: Types.ObjectId | ObjectId,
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
export async function borrarContrato(
  connection: Connection,
  fileId: Types.ObjectId | ObjectId,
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
