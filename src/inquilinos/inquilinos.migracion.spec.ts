import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { Sede } from '../sedes/schemas/sede.schema';
import { Unidad } from '../sedes/schemas/unidad.schema';
import { InquilinosService } from './inquilinos.service';
import {
  Inquilino,
  UNIDAD_INDEX_FILTER,
  UNIDAD_INDEX_NAME,
} from './schemas/inquilino.schema';
import { CalculoMedidor } from '../calculos-medidor/schemas/calculo-medidor.schema';
import { Voucher } from '../vouchers/schemas/voucher.schema';
import { ComprobanteEnviado } from '../comprobantes/schemas/comprobante-enviado.schema';

/** SPEC 19: sent receipts, unused by these tests. */
const comprobanteModelStub = {};

const UNIDAD_A = new Types.ObjectId();
const UNIDAD_B = new Types.ObjectId();
const SEDE_A = new Types.ObjectId();
const SEDE_B = new Types.ObjectId();

describe('InquilinosService.migrarSedeEIndiceDeInquilinos', () => {
  let service: InquilinosService;
  const inquilinos = {
    distinct: jest.fn(),
    updateMany: jest.fn(),
    indexes: jest.fn(),
    createIndex: jest.fn(),
    dropIndex: jest.fn(),
  };
  const unidadesFind = jest.fn();

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        InquilinosService,
        {
          provide: getModelToken(Inquilino.name),
          useValue: { collection: inquilinos },
        },
        {
          provide: getModelToken(Unidad.name),
          useValue: { collection: { find: unidadesFind } },
        },
        { provide: getModelToken(Sede.name), useValue: {} },
        { provide: getModelToken(User.name), useValue: {} },
        { provide: getModelToken(Voucher.name), useValue: {} },
        { provide: getModelToken(CalculoMedidor.name), useValue: {} },
        {
          provide: getModelToken(ComprobanteEnviado.name),
          useValue: comprobanteModelStub,
        },
      ],
    }).compile();
    service = moduleRef.get(InquilinosService);
    inquilinos.updateMany.mockResolvedValue({ modifiedCount: 1 });
  });

  const indexesWith = (...names: string[]) =>
    inquilinos.indexes.mockResolvedValue([
      { name: '_id_', key: { _id: 1 } },
      ...names.map((name) => ({ name, key: { unidad: 1 } })),
    ]);

  it('fills the sede of old stays from their unit and replaces unidad_1', async () => {
    inquilinos.distinct.mockResolvedValue([UNIDAD_A, UNIDAD_B]);
    unidadesFind.mockReturnValue({
      toArray: () =>
        Promise.resolve([
          { _id: UNIDAD_A, sede: SEDE_A },
          { _id: UNIDAD_B, sede: SEDE_B },
        ]),
    });
    indexesWith('unidad_1');

    await expect(service.migrarSedeEIndiceDeInquilinos()).resolves.toEqual({
      sedesCompletadas: 2,
      indiceReemplazado: true,
    });

    expect(inquilinos.distinct).toHaveBeenCalledWith('unidad', {
      sede: { $exists: false },
      unidad: { $type: 'objectId' },
    });
    expect(inquilinos.updateMany).toHaveBeenCalledWith(
      { sede: { $exists: false }, unidad: UNIDAD_A },
      { $set: { sede: SEDE_A } },
    );
    expect(inquilinos.updateMany).toHaveBeenCalledWith(
      { sede: { $exists: false }, unidad: UNIDAD_B },
      { $set: { sede: SEDE_B } },
    );
    // The new index exists before the old one is dropped.
    expect(inquilinos.createIndex).toHaveBeenCalledWith(
      { unidad: 1 },
      {
        name: UNIDAD_INDEX_NAME,
        unique: true,
        partialFilterExpression: UNIDAD_INDEX_FILTER,
      },
    );
    expect(inquilinos.dropIndex).toHaveBeenCalledWith('unidad_1');
    expect(inquilinos.createIndex.mock.invocationCallOrder[0]).toBeLessThan(
      inquilinos.dropIndex.mock.invocationCallOrder[0],
    );
  });

  it('changes nothing when everything is already migrated', async () => {
    inquilinos.distinct.mockResolvedValue([]);
    indexesWith(UNIDAD_INDEX_NAME);

    await expect(service.migrarSedeEIndiceDeInquilinos()).resolves.toEqual({
      sedesCompletadas: 0,
      indiceReemplazado: false,
    });
    expect(unidadesFind).not.toHaveBeenCalled();
    expect(inquilinos.updateMany).not.toHaveBeenCalled();
    expect(inquilinos.createIndex).not.toHaveBeenCalled();
    expect(inquilinos.dropIndex).not.toHaveBeenCalled();
  });

  it('skips units whose sede is not an ObjectId', async () => {
    inquilinos.distinct.mockResolvedValue([UNIDAD_A]);
    unidadesFind.mockReturnValue({
      toArray: () => Promise.resolve([{ _id: UNIDAD_A, sede: 'texto' }]),
    });
    indexesWith(UNIDAD_INDEX_NAME);

    await expect(service.migrarSedeEIndiceDeInquilinos()).resolves.toEqual({
      sedesCompletadas: 0,
      indiceReemplazado: false,
    });
    expect(inquilinos.updateMany).not.toHaveBeenCalled();
  });

  it('creates the index when the collection does not exist yet', async () => {
    inquilinos.distinct.mockResolvedValue([]);
    inquilinos.indexes.mockRejectedValue(
      Object.assign(new Error('ns does not exist'), { code: 26 }),
    );

    await expect(service.migrarSedeEIndiceDeInquilinos()).resolves.toEqual({
      sedesCompletadas: 0,
      indiceReemplazado: false,
    });
    expect(inquilinos.createIndex).toHaveBeenCalled();
    expect(inquilinos.dropIndex).not.toHaveBeenCalled();
  });
});
