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
  borrarContrato,
  CONTRATOS_BUCKET,
  guardarContrato,
  leerContrato,
  nombreContrato,
} from './contratos.storage';

const db = { name: 'test-db' };
const connection = { db } as unknown as Connection;

describe('contratos.storage (SPEC 17)', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('names the file contrato-<dniNormalizado>.pdf', () => {
    expect(nombreContrato('12345678')).toBe('contrato-12345678.pdf');
  });

  it('stores the PDF in the contratos bucket and resolves to its id', async () => {
    const id = new ObjectId();
    const upload = Object.assign(new EventEmitter(), {
      id,
      end: jest.fn(function (this: EventEmitter) {
        this.emit('finish');
      }),
    });
    bucket.openUploadStream.mockReturnValue(upload);
    const pdf = Buffer.from('%PDF-1.4 test');

    const fileId = await guardarContrato(connection, pdf, '12345678');

    expect(fileId).toBe(id);
    expect(GridFSBucket).toHaveBeenCalledWith(db, {
      bucketName: CONTRATOS_BUCKET,
    });
    expect(CONTRATOS_BUCKET).toBe('contratos');
    expect(bucket.openUploadStream).toHaveBeenCalledWith(
      'contrato-12345678.pdf',
      { contentType: 'application/pdf' },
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
      guardarContrato(connection, Buffer.from('%PDF-'), '1'),
    ).rejects.toThrow('disk full');
  });

  it('reads the whole PDF back', async () => {
    const id = new ObjectId();
    const stream = new PassThrough();
    bucket.openDownloadStream.mockReturnValue(stream);

    const result = leerContrato(connection, id);
    stream.write(Buffer.from('%PDF-'));
    stream.end(Buffer.from('1.4'));

    await expect(result).resolves.toEqual(Buffer.from('%PDF-1.4'));
    expect(bucket.openDownloadStream).toHaveBeenCalledWith(id);
  });

  it('reads null when the file is not in GridFS', async () => {
    const stream = new PassThrough();
    bucket.openDownloadStream.mockReturnValue(stream);

    const result = leerContrato(connection, new ObjectId());
    stream.destroy(
      Object.assign(new Error('FileNotFound: file x was not found'), {
        code: 'ENOENT',
      }),
    );

    await expect(result).resolves.toBeNull();
  });

  it('deletes the file by id', async () => {
    const id = new ObjectId();
    bucket.delete.mockResolvedValue(undefined);

    await borrarContrato(connection, id);

    expect(bucket.delete).toHaveBeenCalledWith(id);
  });

  it('ignores a file that is already gone', async () => {
    bucket.delete.mockRejectedValue(
      new MongoRuntimeError('File not found for id 123'),
    );

    await expect(
      borrarContrato(connection, new ObjectId()),
    ).resolves.toBeUndefined();
  });

  it('rethrows any other delete error', async () => {
    bucket.delete.mockRejectedValue(new Error('connection lost'));

    await expect(borrarContrato(connection, new ObjectId())).rejects.toThrow(
      'connection lost',
    );
  });
});
