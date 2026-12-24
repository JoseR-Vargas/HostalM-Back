import { BadRequestException, ConflictException } from '@nestjs/common';
import { getConnectionToken, getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import type { MemoryUploadedFile } from '../common/uploaded-file';
import {
  EstadiaCarga,
  InquilinosService,
} from '../inquilinos/inquilinos.service';
import {
  CalculosMedidorService,
  EntradaMedicion,
} from './calculos-medidor.service';
import { PRECIO_KWH } from './cadena';
import { CalculoMedidor } from './schemas/calculo-medidor.schema';

const ESTADIA: EstadiaCarga = {
  inquilino: new Types.ObjectId(),
  unidad: new Types.ObjectId(),
  nombre: 'Ana',
  apellido: 'Paz',
  dni: '30.111.222',
  email: 'ana@x.com',
  identificador: '4',
  lecturaCorregida: null,
};
const AHORA = new Date('2026-12-23T15:00:00.000Z');
const FOTO = { originalname: 'f.jpg' } as MemoryUploadedFile;

/** `findOne(...).sort(...).select(...).lean()` resolving `value`. */
interface Consulta {
  sort: jest.Mock<Consulta, [unknown]>;
  select: jest.Mock<Consulta, [unknown]>;
  lean: jest.Mock<Promise<unknown>, []>;
}
function consulta(value: unknown): Consulta {
  const q: Consulta = {
    sort: jest.fn<Consulta, [unknown]>(() => q),
    select: jest.fn<Consulta, [unknown]>(() => q),
    lean: jest.fn(() => Promise.resolve(value)),
  };
  return q;
}

/** A body that also sends the values the backend computes itself (old clients do). */
const BODY_CON_VALORES_FALSOS: EntradaMedicion = Object.assign(
  { medicionAnterior: '0', medicionActual: '2.45' },
  {
    consumoCalculado: '1',
    montoTotal: '1',
    precioKWH: '1',
    fechaRegistro: '2020-01-01',
    timestamp: '1',
  },
);

describe('CalculosMedidorService reading chain (SPEC 17)', () => {
  let service: CalculosMedidorService;
  let create: jest.SpyInstance;
  const model = {
    findOne: jest.fn<Consulta, [unknown]>(),
    exists: jest.fn(),
    findById: jest.fn(),
  };
  const inquilinos = {
    consumirLecturaCorregida: jest.fn(),
    restaurarLecturaCorregida: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        CalculosMedidorService,
        { provide: getModelToken(CalculoMedidor.name), useValue: model },
        { provide: getConnectionToken(), useValue: {} },
        { provide: InquilinosService, useValue: inquilinos },
      ],
    }).compile();
    service = moduleRef.get(CalculosMedidorService);
    create = jest
      .spyOn(service, 'create')
      .mockResolvedValue({ _id: 'c1' } as never);
    model.exists.mockResolvedValue(null);
  });

  const ultima = (value: unknown) => {
    const q = consulta(value);
    model.findOne.mockReturnValue(q);
    return q;
  };

  describe('anteriorDeEstadia', () => {
    it('reads the last reading of the stay (newest by date, then _id) and the month', async () => {
      const previa = {
        _id: new Types.ObjectId(),
        medicionActual: 2.45,
        fechaRegistro: new Date('2026-11-20T10:00:00.000Z'),
      };
      const q = ultima(previa);

      await expect(service.anteriorDeEstadia(ESTADIA, AHORA)).resolves.toEqual({
        inicial: false,
        medicionAnterior: 2.45,
        origen: 'previa',
        fecha: previa.fechaRegistro,
        medicionPrevia: previa._id,
        yaCargoEsteMes: false,
      });
      expect(model.findOne).toHaveBeenCalledWith({
        inquilino: ESTADIA.inquilino,
      });
      expect(q.sort).toHaveBeenCalledWith({ fechaRegistro: -1, _id: -1 });
      // SPEC 08 readings have no `mes`: they count by their date in the Argentina month.
      expect(model.exists).toHaveBeenCalledWith({
        inquilino: ESTADIA.inquilino,
        $or: [
          { mes: '2026-12' },
          {
            mes: null,
            fechaRegistro: {
              $gte: new Date('2026-12-01T03:00:00.000Z'),
              $lt: new Date('2027-01-01T03:00:00.000Z'),
            },
          },
        ],
      });
    });

    it('is initial without readings, and reports a reading already made this month', async () => {
      ultima(null);
      model.exists.mockResolvedValue({ _id: 'x' });
      await expect(
        service.anteriorDeEstadia(ESTADIA, AHORA),
      ).resolves.toMatchObject({
        inicial: true,
        origen: 'inicial',
        yaCargoEsteMes: true,
      });
    });
  });

  describe('registrar', () => {
    it('answers 409 when the stay already has this month’s reading, before validating or uploading', async () => {
      ultima(null);
      model.exists.mockResolvedValue({ _id: 'x' });
      await expect(service.registrar(ESTADIA, {}, {}, AHORA)).rejects.toThrow(
        new ConflictException('Ya cargaste la medición de este mes'),
      );
      expect(create).not.toHaveBeenCalled();
    });

    it('saves the initial reading with both photos and server-side values', async () => {
      ultima(null);
      await service.registrar(
        ESTADIA,
        BODY_CON_VALORES_FALSOS,
        { fotoAnterior: FOTO, fotoActual: FOTO },
        AHORA,
      );
      expect(create).toHaveBeenCalledWith(
        {
          nombre: 'Ana',
          apellido: 'Paz',
          dni: '30.111.222',
          habitacion: '4',
          inquilino: ESTADIA.inquilino,
          unidad: ESTADIA.unidad,
          medicionAnterior: 0,
          medicionActual: 2.45,
          consumoCalculado: 2.45,
          montoTotal: 1076.19,
          precioKWH: PRECIO_KWH,
          fechaRegistro: AHORA,
          timestamp: AHORA.getTime(),
          origenAnterior: 'inicial',
          medicionPrevia: null,
          mes: '2026-12',
        },
        FOTO,
        FOTO,
      );
    });

    it('chains to the last reading, ignores the body anterior and does not store an anterior photo', async () => {
      const previa = {
        _id: new Types.ObjectId(),
        medicionActual: 2.45,
        fechaRegistro: new Date('2026-11-20T10:00:00.000Z'),
      };
      ultima(previa);
      await service.registrar(
        ESTADIA,
        { medicionAnterior: '4.40', medicionActual: '4.48' },
        { fotoAnterior: FOTO, fotoActual: FOTO },
        AHORA,
      );
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          medicionAnterior: 2.45,
          medicionActual: 4.48,
          consumoCalculado: 2.03,
          origenAnterior: 'previa',
          medicionPrevia: previa._id,
        }),
        undefined,
        FOTO,
      );
      expect(inquilinos.consumirLecturaCorregida).not.toHaveBeenCalled();
    });

    it('claims the admin correction before saving and uses it', async () => {
      ultima({
        _id: new Types.ObjectId(),
        medicionActual: 9,
        fechaRegistro: AHORA,
      });
      const correccion = {
        valor: 3,
        motivo: 'Mal',
        fecha: new Date('2026-12-01'),
      };
      const orden: string[] = [];
      inquilinos.consumirLecturaCorregida.mockImplementation(() => {
        orden.push('claim');
        return Promise.resolve(true);
      });
      create.mockImplementation(() => {
        orden.push('create');
        return Promise.resolve({ _id: 'c1' });
      });
      await service.registrar(
        { ...ESTADIA, lecturaCorregida: correccion },
        { medicionActual: '4' },
        { fotoActual: FOTO },
        AHORA,
      );
      expect(orden).toEqual(['claim', 'create']);
      expect(create).toHaveBeenCalledWith(
        expect.objectContaining({
          medicionAnterior: 3,
          consumoCalculado: 1,
          origenAnterior: 'correccion',
          medicionPrevia: null,
        }),
        undefined,
        FOTO,
      );
      expect(inquilinos.consumirLecturaCorregida).toHaveBeenCalledWith(
        ESTADIA.inquilino,
        correccion.fecha,
      );
      expect(inquilinos.restaurarLecturaCorregida).not.toHaveBeenCalled();
    });

    it('answers 409 and saves nothing when another upload already took the correction', async () => {
      ultima(null);
      inquilinos.consumirLecturaCorregida.mockResolvedValue(false);
      await expect(
        service.registrar(
          {
            ...ESTADIA,
            lecturaCorregida: { valor: 1, motivo: 'x', fecha: AHORA },
          },
          { medicionActual: '2' },
          { fotoActual: FOTO },
          AHORA,
        ),
      ).rejects.toThrow(
        new ConflictException('Ya cargaste la medición de este mes'),
      );
      expect(create).not.toHaveBeenCalled();
    });

    it('puts the correction back when saving fails', async () => {
      ultima(null);
      const correccion = { valor: 1, motivo: 'x', fecha: AHORA };
      inquilinos.consumirLecturaCorregida.mockResolvedValue(true);
      create.mockRejectedValue(new Error('GridFS down'));
      await expect(
        service.registrar(
          { ...ESTADIA, lecturaCorregida: correccion },
          { medicionActual: '2' },
          { fotoActual: FOTO },
          AHORA,
        ),
      ).rejects.toThrow('GridFS down');
      expect(inquilinos.restaurarLecturaCorregida).toHaveBeenCalledWith(
        ESTADIA.inquilino,
        correccion,
      );
    });

    it('keeps validation errors as 400 and saves nothing', async () => {
      ultima(null);
      await expect(
        service.registrar(
          ESTADIA,
          { medicionActual: '2' },
          { fotoActual: FOTO },
          AHORA,
        ),
      ).rejects.toThrow(new BadRequestException('Ingresá la medición inicial'));
      expect(create).not.toHaveBeenCalled();
    });

    it('turns a duplicate month (concurrent upload) into 409 and keeps the correction', async () => {
      ultima(null);
      inquilinos.consumirLecturaCorregida.mockResolvedValue(true);
      create.mockRejectedValue(
        Object.assign(new Error('E11000 duplicate key'), {
          code: 11000,
          keyPattern: { inquilino: 1, mes: 1 },
        }),
      );
      await expect(
        service.registrar(
          {
            ...ESTADIA,
            lecturaCorregida: { valor: 1, motivo: 'x', fecha: AHORA },
          },
          { medicionActual: '2' },
          { fotoActual: FOTO },
          AHORA,
        ),
      ).rejects.toThrow(
        new ConflictException('Ya cargaste la medición de este mes'),
      );
      expect(inquilinos.restaurarLecturaCorregida).toHaveBeenCalled();
    });
  });

  describe('list transform', () => {
    it('gives a chained reading an anterior photo URL (the previous reading photo)', () => {
      const doc = {
        _id: 'c2',
        toObject: () => ({
          _id: 'c2',
          medicionPrevia: new Types.ObjectId(),
          fotoAnteriorData: null,
        }),
      };
      const t = (
        service as unknown as {
          transformCalculoWithImageUrls: (d: unknown) => {
            fotoAnteriorUrl?: string;
          };
        }
      ).transformCalculoWithImageUrls(doc);
      expect(t.fotoAnteriorUrl).toBe('/api/calculos-medidor/c2/foto-anterior');
    });

    it('keeps no anterior URL without own photo and without a previous reading', () => {
      const doc = {
        _id: 'c3',
        toObject: () => ({ _id: 'c3', medicionPrevia: null }),
      };
      const t = (
        service as unknown as {
          transformCalculoWithImageUrls: (d: unknown) => {
            fotoAnteriorUrl?: string;
          };
        }
      ).transformCalculoWithImageUrls(doc);
      expect(t.fotoAnteriorUrl).toBeUndefined();
    });
  });

  describe('getFotoAnteriorResource', () => {
    it('falls back to the current photo of the previous reading', async () => {
      const previa = new Types.ObjectId();
      model.findById.mockResolvedValue({ medicionPrevia: previa });
      const actual = jest
        .spyOn(service, 'getFotoActualResource')
        .mockResolvedValue({
          type: 'buffer',
          data: Buffer.from('x'),
          mimeType: 'image/jpeg',
        });

      await expect(
        service.getFotoAnteriorResource('c2'),
      ).resolves.toMatchObject({
        type: 'buffer',
      });
      expect(actual).toHaveBeenCalledWith(previa.toString());
    });

    it('answers null without own photo and without a previous reading', async () => {
      model.findById.mockResolvedValue({ medicionPrevia: null });
      await expect(service.getFotoAnteriorResource('c2')).resolves.toBeNull();
    });
  });
});
