import { EventEmitter } from 'events';
import { PassThrough } from 'stream';
import { MongoRuntimeError, ObjectId } from 'mongodb';
import type { Connection } from 'mongoose';

const bucket = {
  openUploadStream: jest.fn(),
  openDownloadStream: jest.fn(),
  delete: jest.fn(),
};
// Records the constructor arguments; always returns the fake bucket.
const GridFSBucket = jest.fn<typeof bucket, [unknown, unknown]>(() => bucket);

jest.mock('mongodb', () => ({
  ...jest.requireActual<object>('mongodb'),
  GridFSBucket: jest.fn((db: unknown, options: unknown) =>
    GridFSBucket(db, options),
  ),
}));

import {
  borrarComprobante,
  COMPROBANTES_BUCKET,
  guardarComprobante,
  leerComprobante,
} from './comprobantes.storage';

const db = { name: 'test-db' };
const connection = { db } as unknown as Connection;

describe('comprobantes.storage (SPEC 19)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('stores the PDF in the comprobantes bucket with its metadata and resolves to its id', async () => {
    const id = new ObjectId();
    const upload = Object.assign(new EventEmitter(), {
      id,
      end: jest.fn(function (this: EventEmitter) {
        this.emit('finish');
      }),
    });
    bucket.openUploadStream.mockReturnValue(upload);
    const pdf = Buffer.from('%PDF-1.4 recibo');
    const inquilino = new ObjectId();

    const fileId = await guardarComprobante(connection, pdf, {
      nombreArchivo: 'Comprobante_Pago.pdf',
      inquilino,
      tipo: 'pago',
    });

    expect(fileId).toBe(id);
    expect(COMPROBANTES_BUCKET).toBe('comprobantes');
    expect(GridFSBucket).toHaveBeenCalledWith(db, {
      bucketName: 'comprobantes',
    });
    expect(bucket.openUploadStream).toHaveBeenCalledWith(
      'Comprobante_Pago.pdf',
      { contentType: 'application/pdf', metadata: { inquilino, tipo: 'pago' } },
    );
    expect(upload.end).toHaveBeenCalledWith(pdf);
  });

  it('rejects when the upload fails', async () => {
    const upload = Object.assign(new EventEmitter(), {
      id: new ObjectId(),
      end: jest.fn(function (this: EventEmitter) {
        this.emit('error', new Error('disk full'));
      }),
    });
    bucket.openUploadStream.mockReturnValue(upload);

    await expect(
      guardarComprobante(connection, Buffer.from('%PDF-'), {
        nombreArchivo: 'x.pdf',
        inquilino: new ObjectId(),
        tipo: 'servicios',
      }),
    ).rejects.toThrow('disk full');
  });

  it('reads the whole PDF back', async () => {
    const id = new ObjectId();
    const stream = new PassThrough();
    bucket.openDownloadStream.mockReturnValue(stream);

    const result = leerComprobante(connection, id);
    stream.write(Buffer.from('%PDF-'));
    stream.end(Buffer.from('1.4'));

    await expect(result).resolves.toEqual(Buffer.from('%PDF-1.4'));
    expect(bucket.openDownloadStream).toHaveBeenCalledWith(id);
  });

  it('reads null when the file is not in GridFS', async () => {
    const stream = new PassThrough();
    bucket.openDownloadStream.mockReturnValue(stream);

    const result = leerComprobante(connection, new ObjectId());
    stream.destroy(
      Object.assign(new Error('FileNotFound: file x was not found'), {
        code: 'ENOENT',
      }),
    );

    await expect(result).resolves.toBeNull();
  });

  it('deletes the file by id and ignores a file that is already gone', async () => {
    const id = new ObjectId();
    bucket.delete.mockResolvedValueOnce(undefined);
    await borrarComprobante(connection, id);
    expect(bucket.delete).toHaveBeenCalledWith(id);

    bucket.delete.mockRejectedValueOnce(
      new MongoRuntimeError('File not found for id 123'),
    );
    await expect(
      borrarComprobante(connection, new ObjectId()),
    ).resolves.toBeUndefined();
  });

  it('rethrows any other delete error', async () => {
    bucket.delete.mockRejectedValue(new Error('connection lost'));

    await expect(borrarComprobante(connection, new ObjectId())).rejects.toThrow(
      'connection lost',
    );
  });
});
