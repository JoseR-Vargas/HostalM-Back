import { Logger, NotFoundException } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { InquilinosService } from '../inquilinos/inquilinos.service';
import { CalculosMedidorService } from './calculos-medidor.service';
import { CalculoMedidor } from './schemas/calculo-medidor.schema';

/** `findById(...).select(...).lean()` resolving `value`. */
interface Consulta {
  select: jest.Mock<Consulta, [string]>;
  lean: jest.Mock<Promise<unknown>, []>;
}
function consulta(value: unknown): Consulta {
  const q: Consulta = {
    select: jest.fn<Consulta, [string]>(() => q),
    lean: jest.fn(() => Promise.resolve(value)),
  };
  return q;
}

const ID = new Types.ObjectId();
const FOTO_ANTERIOR = new Types.ObjectId();
const FOTO_ACTUAL = new Types.ObjectId();
const FOTO_ACTUAL_DATA = {
  filename: 'actual.jpg',
  mimeType: 'image/jpeg',
  size: 120,
  uploadedAt: new Date('2026-12-20T14:03:00.000Z'),
};

describe('CalculosMedidorService.borrar (SPEC 18)', () => {
  let service: CalculosMedidorService;
  const model = {
    findById: jest.fn<Consulta, [string]>(),
    updateOne: jest.fn(),
    deleteOne: jest.fn(),
    exists: jest.fn(),
  };
  const bucket = { delete: jest.fn() };
  let logError: jest.SpyInstance;

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        CalculosMedidorService,
        { provide: getModelToken(CalculoMedidor.name), useValue: model },
        { provide: getConnectionToken(), useValue: {} },
        { provide: InquilinosService, useValue: {} },
      ],
    }).compile();
    service = moduleRef.get(CalculosMedidorService);
    jest
      .spyOn(
        service as unknown as { getBucket: () => typeof bucket },
        'getBucket',
      )
      .mockReturnValue(bucket);
    logError = jest
      .spyOn(Logger.prototype, 'error')
      .mockImplementation(() => undefined);
    model.updateOne.mockResolvedValue({ matchedCount: 0 });
    model.deleteOne.mockResolvedValue({ deletedCount: 1 });
    // No other reading uses the files, unless a test says so.
    model.exists.mockResolvedValue(null);
    bucket.delete.mockResolvedValue(undefined);
  });
  afterEach(() => logError.mockRestore());

  const existe = (calculo: Record<string, unknown>) => {
    const q = consulta({ _id: ID, ...calculo });
    model.findById.mockReturnValue(q);
    return q;
  };

  it('answers 404 Medición no encontrada and deletes nothing', async () => {
    model.findById.mockReturnValue(consulta(null));

    await expect(service.borrar(ID.toString())).rejects.toThrow(
      new NotFoundException('Medición no encontrada'),
    );
    expect(model.updateOne).not.toHaveBeenCalled();
    expect(model.deleteOne).not.toHaveBeenCalled();
    expect(bucket.delete).not.toHaveBeenCalled();
  });

  it('deletes the document and both own photos when no reading uses it as anterior', async () => {
    existe({
      fotoAnteriorFileId: FOTO_ANTERIOR,
      fotoActualFileId: FOTO_ACTUAL,
      fotoActualData: FOTO_ACTUAL_DATA,
    });

    await service.borrar(ID.toString());

    expect(model.findById).toHaveBeenCalledWith(ID.toString());
    expect(model.deleteOne).toHaveBeenCalledWith({ _id: ID });
    expect(bucket.delete.mock.calls).toEqual([[FOTO_ANTERIOR], [FOTO_ACTUAL]]);
  });

  it('hands its current photo to the next chained reading as its own anterior photo and keeps the file', async () => {
    existe({ fotoActualFileId: FOTO_ACTUAL, fotoActualData: FOTO_ACTUAL_DATA });
    model.updateOne.mockResolvedValue({ matchedCount: 1 });
    // After the hand-over, the next reading owns the file as its anterior photo.
    model.exists.mockResolvedValue({ _id: new Types.ObjectId() });

    await service.borrar(ID.toString());

    expect(model.updateOne).toHaveBeenCalledWith(
      { medicionPrevia: ID },
      {
        $set: {
          medicionPrevia: null,
          fotoAnteriorFileId: FOTO_ACTUAL,
          fotoAnteriorData: FOTO_ACTUAL_DATA,
        },
      },
    );
    // The hand-over happens before the document goes away.
    expect(model.updateOne.mock.invocationCallOrder[0]).toBeLessThan(
      model.deleteOne.mock.invocationCallOrder[0],
    );
    expect(model.deleteOne).toHaveBeenCalledWith({ _id: ID });
    expect(bucket.delete).not.toHaveBeenCalled();
  });

  it('never deletes a file another reading still uses, also on a retry after the hand-over', async () => {
    // A retry: the first attempt handed the photo over and then failed, so nothing matches now.
    existe({
      fotoAnteriorFileId: FOTO_ANTERIOR,
      fotoActualFileId: FOTO_ACTUAL,
    });
    model.updateOne.mockResolvedValue({ matchedCount: 0 });
    model.exists.mockImplementation(
      (filtro: { $or: Record<string, Types.ObjectId>[] }) =>
        Promise.resolve(
          filtro.$or.some((c) => Object.values(c)[0] === FOTO_ACTUAL)
            ? { _id: new Types.ObjectId() }
            : null,
        ),
    );

    await service.borrar(ID.toString());

    expect(model.exists).toHaveBeenCalledWith({
      $or: [
        { fotoAnteriorFileId: FOTO_ACTUAL },
        { fotoActualFileId: FOTO_ACTUAL },
      ],
    });
    expect(bucket.delete.mock.calls).toEqual([[FOTO_ANTERIOR]]);
  });

  it('keeps and logs a file when it cannot check whether another reading uses it', async () => {
    existe({ fotoActualFileId: FOTO_ACTUAL });
    model.exists.mockRejectedValue(new Error('connection lost'));

    await expect(service.borrar(ID.toString())).resolves.toBeUndefined();
    expect(bucket.delete).not.toHaveBeenCalled();
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining(FOTO_ACTUAL.toString()),
      expect.any(Error),
    );
  });

  it('hands over a legacy photo stored as a buffer', async () => {
    const legacy = { ...FOTO_ACTUAL_DATA, data: Buffer.from('jpg') };
    existe({ fotoActualData: legacy });
    model.updateOne.mockResolvedValue({ matchedCount: 1 });

    await service.borrar(ID.toString());

    expect(model.updateOne).toHaveBeenCalledWith(
      { medicionPrevia: ID },
      { $set: { medicionPrevia: null, fotoAnteriorData: legacy } },
    );
    expect(bucket.delete).not.toHaveBeenCalled();
  });

  it('only clears the link of the next reading when it has no current photo', async () => {
    existe({ fotoAnteriorFileId: FOTO_ANTERIOR });
    model.updateOne.mockResolvedValue({ matchedCount: 1 });

    await service.borrar(ID.toString());

    expect(model.updateOne).toHaveBeenCalledWith(
      { medicionPrevia: ID },
      { $set: { medicionPrevia: null } },
    );
    expect(bucket.delete.mock.calls).toEqual([[FOTO_ANTERIOR]]);
  });

  it('deletes a legacy reading with only buffered photos without touching GridFS', async () => {
    existe({
      fotoActualData: { ...FOTO_ACTUAL_DATA, data: Buffer.from('jpg') },
    });

    await service.borrar(ID.toString());

    expect(model.deleteOne).toHaveBeenCalledWith({ _id: ID });
    expect(bucket.delete).not.toHaveBeenCalled();
  });

  it('deletes both files of a reading that was handed its anterior photo earlier, with no next reading', async () => {
    existe({
      fotoAnteriorFileId: FOTO_ANTERIOR,
      fotoActualFileId: FOTO_ACTUAL,
    });

    await service.borrar(ID.toString());

    expect(bucket.delete.mock.calls).toEqual([[FOTO_ANTERIOR], [FOTO_ACTUAL]]);
  });

  it('treats a file already gone from GridFS as deleted', async () => {
    existe({ fotoActualFileId: FOTO_ACTUAL });
    bucket.delete.mockRejectedValue(
      new Error(`File not found for id ${FOTO_ACTUAL.toString()}`),
    );

    await expect(service.borrar(ID.toString())).resolves.toBeUndefined();
    expect(logError).not.toHaveBeenCalled();
  });

  it('logs the fileId of a photo it could not delete and still succeeds', async () => {
    existe({
      fotoAnteriorFileId: FOTO_ANTERIOR,
      fotoActualFileId: FOTO_ACTUAL,
    });
    bucket.delete
      .mockRejectedValueOnce(new Error('connection lost'))
      .mockResolvedValueOnce(undefined);

    await expect(service.borrar(ID.toString())).resolves.toBeUndefined();
    expect(model.deleteOne).toHaveBeenCalledWith({ _id: ID });
    // The second photo is still deleted after the first one failed.
    expect(bucket.delete).toHaveBeenCalledTimes(2);
    expect(logError).toHaveBeenCalledWith(
      expect.stringContaining(FOTO_ANTERIOR.toString()),
      expect.any(Error),
    );
  });
});
