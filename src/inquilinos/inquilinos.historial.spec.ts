import { Logger } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { CalculoMedidor } from '../calculos-medidor/schemas/calculo-medidor.schema';
import { Sede } from '../sedes/schemas/sede.schema';
import { Unidad } from '../sedes/schemas/unidad.schema';
import { Voucher } from '../vouchers/schemas/voucher.schema';
import { InquilinosService } from './inquilinos.service';
import { Inquilino } from './schemas/inquilino.schema';
import { ComprobanteEnviado } from '../comprobantes/schemas/comprobante-enviado.schema';

const ESTADIA = new Types.ObjectId();
const UNIDAD = new Types.ObjectId();

const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) });

interface Consulta {
  select: jest.Mock<Consulta, [string]>;
  sort: jest.Mock<Consulta, [object]>;
  limit: jest.Mock<Consulta, [number]>;
  lean: jest.Mock<Promise<unknown[]>, []>;
}

/** A `find` query: records every chained call and resolves `rows` on `lean`. */
function consulta(rows: unknown[]): Consulta {
  const q = {} as Consulta;
  q.select = jest.fn<Consulta, [string]>(() => q);
  q.sort = jest.fn<Consulta, [object]>(() => q);
  q.limit = jest.fn<Consulta, [number]>(() => q);
  q.lean = jest.fn<Promise<unknown[]>, []>(() => Promise.resolve(rows));
  return q;
}

const VACIO = {
  mediciones: [],
  vouchers: [],
  recibosAlquiler: [],
  recibosServicios: [],
};

describe('InquilinosService.cargasDeEstadia (SPEC 16)', () => {
  let service: InquilinosService;
  const inquilinoModel = { findOne: jest.fn() };
  const voucherModel = { find: jest.fn() };
  const calculoModel = { find: jest.fn() };
  const comprobanteModel = { find: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        InquilinosService,
        { provide: getModelToken(Inquilino.name), useValue: inquilinoModel },
        { provide: getModelToken(Unidad.name), useValue: {} },
        { provide: getModelToken(Sede.name), useValue: {} },
        { provide: getModelToken(User.name), useValue: {} },
        { provide: getModelToken(Voucher.name), useValue: voucherModel },
        { provide: getModelToken(CalculoMedidor.name), useValue: calculoModel },
        {
          provide: getModelToken(ComprobanteEnviado.name),
          useValue: comprobanteModel,
        },
      ],
    }).compile();
    service = moduleRef.get(InquilinosService);
  });

  it('reads the 10 newest records of the current confirmed stay; a reading carries only its date (SPEC 18)', async () => {
    inquilinoModel.findOne.mockReturnValue(
      lean({ _id: ESTADIA, unidad: UNIDAD, fechaSalida: null }),
    );
    const medicion = {
      _id: new Types.ObjectId(),
      fechaRegistro: new Date('2026-12-20T14:03:00.000Z'),
      medicionAnterior: 100,
      medicionActual: 150,
      consumoCalculado: 50,
      montoTotal: 12500,
    };
    const voucher = {
      _id: new Types.ObjectId(),
      timestamp: new Date('2026-12-21T10:00:00.000Z'),
      monto: 15000.5,
      ref4: '1234',
      estado: 'pendiente',
    };
    const qm = consulta([medicion]);
    const qv = consulta([voucher]);
    calculoModel.find.mockReturnValue(qm);
    voucherModel.find.mockReturnValue(qv);
    comprobanteModel.find.mockReturnValue(consulta([]));

    await expect(
      service.cargasDeEstadia('12345678', 'ana@x.com'),
    ).resolves.toEqual({
      // SPEC 18: no readings, consumption or amount reach the tenant, even if the query returned them.
      mediciones: [
        { _id: medicion._id, fechaRegistro: medicion.fechaRegistro },
      ],
      vouchers: [voucher],
      recibosAlquiler: [],
      recibosServicios: [],
    });

    expect(inquilinoModel.findOne).toHaveBeenCalledWith({
      dniNormalizado: '12345678',
      email: 'ana@x.com',
      fechaSalida: null,
    });
    expect(calculoModel.find).toHaveBeenCalledWith({ inquilino: ESTADIA });
    expect(qm.select).toHaveBeenCalledWith('fechaRegistro');
    expect(qm.sort).toHaveBeenCalledWith({ fechaRegistro: -1, _id: -1 });
    expect(qm.limit).toHaveBeenCalledWith(10);
    expect(voucherModel.find).toHaveBeenCalledWith({ inquilino: ESTADIA });
    expect(qv.select).toHaveBeenCalledWith('timestamp monto ref4 estado');
    expect(qv.sort).toHaveBeenCalledWith({ timestamp: -1, _id: -1 });
    expect(qv.limit).toHaveBeenCalledWith(10);
  });

  it('answers empty lists for a pending stay, without reading the records', async () => {
    inquilinoModel.findOne.mockReturnValue(
      lean({ _id: ESTADIA, unidad: null, fechaSalida: null }),
    );
    await expect(
      service.cargasDeEstadia('12345678', 'ana@x.com'),
    ).resolves.toEqual(VACIO);
    expect(calculoModel.find).not.toHaveBeenCalled();
    expect(voucherModel.find).not.toHaveBeenCalled();
    expect(comprobanteModel.find).not.toHaveBeenCalled();
  });

  it('answers empty lists without a current stay', async () => {
    inquilinoModel.findOne.mockReturnValue(lean(null));
    await expect(
      service.cargasDeEstadia('12345678', 'ana@x.com'),
    ).resolves.toEqual(VACIO);
    expect(voucherModel.find).not.toHaveBeenCalled();
  });

  it('never searches with an empty DNI', async () => {
    await expect(service.cargasDeEstadia('', 'ana@x.com')).resolves.toEqual(
      VACIO,
    );
    expect(inquilinoModel.findOne).not.toHaveBeenCalled();
  });
  describe('sent receipts (SPEC 19)', () => {
    beforeEach(() => {
      inquilinoModel.findOne.mockReturnValue(
        lean({ _id: ESTADIA, unidad: UNIDAD, fechaSalida: null }),
      );
      calculoModel.find.mockReturnValue(consulta([]));
      voucherModel.find.mockReturnValue(consulta([]));
    });

    it('reads the 10 newest of each type of the current stay, with only _id, periodo and enviadoEn', async () => {
      const recibo = (periodo: string) => ({
        _id: new Types.ObjectId(),
        periodo,
        enviadoEn: new Date('2026-12-24T18:00:00.000Z'),
        archivoId: new Types.ObjectId(),
        tipo: 'pago',
      });
      const alquiler = recibo('Diciembre 2026');
      const servicios = recibo('Noviembre 2026');
      const qa = consulta([alquiler]);
      const qs = consulta([servicios]);
      comprobanteModel.find.mockImplementation(({ tipo }: { tipo: string }) =>
        tipo === 'pago' ? qa : qs,
      );

      const cargas = await service.cargasDeEstadia('12345678', 'ana@x.com');

      expect(cargas.recibosAlquiler).toEqual([
        {
          _id: alquiler._id,
          periodo: 'Diciembre 2026',
          enviadoEn: alquiler.enviadoEn,
        },
      ]);
      expect(cargas.recibosServicios).toEqual([
        {
          _id: servicios._id,
          periodo: 'Noviembre 2026',
          enviadoEn: servicios.enviadoEn,
        },
      ]);
      expect(comprobanteModel.find).toHaveBeenCalledWith({
        inquilino: ESTADIA,
        tipo: 'pago',
      });
      expect(comprobanteModel.find).toHaveBeenCalledWith({
        inquilino: ESTADIA,
        tipo: 'servicios',
      });
      for (const q of [qa, qs]) {
        expect(q.select).toHaveBeenCalledWith('periodo enviadoEn');
        expect(q.sort).toHaveBeenCalledWith({ enviadoEn: -1, _id: -1 });
        expect(q.limit).toHaveBeenCalledWith(10);
      }
    });
  });
  describe('a failing receipt query (SPEC 20)', () => {
    afterEach(() => jest.restoreAllMocks());

    it('answers an empty list for that type and keeps the other lists', async () => {
      const logError = jest
        .spyOn(Logger.prototype, 'error')
        .mockImplementation(() => undefined);
      inquilinoModel.findOne.mockReturnValue(
        lean({ _id: ESTADIA, unidad: UNIDAD, fechaSalida: null }),
      );
      const medicion = { _id: new Types.ObjectId(), fechaRegistro: new Date() };
      const voucher = { _id: new Types.ObjectId(), estado: 'pendiente' };
      const servicios = {
        _id: new Types.ObjectId(),
        periodo: 'Noviembre 2026',
        enviadoEn: new Date(),
      };
      calculoModel.find.mockReturnValue(consulta([medicion]));
      voucherModel.find.mockReturnValue(consulta([voucher]));
      const falla = consulta([]);
      falla.lean.mockRejectedValue(new Error('timeout'));
      comprobanteModel.find.mockImplementation(({ tipo }: { tipo: string }) =>
        tipo === 'pago' ? falla : consulta([servicios]),
      );

      await expect(
        service.cargasDeEstadia('12345678', 'ana@x.com'),
      ).resolves.toEqual({
        mediciones: [medicion],
        vouchers: [voucher],
        recibosAlquiler: [],
        recibosServicios: [servicios],
      });
      expect(logError).toHaveBeenCalledWith(
        expect.stringContaining('recibos de pago'),
        expect.any(String),
      );
    });
    it.each([
      ['servicios', ['servicios']],
      ['both types', ['pago', 'servicios']],
    ])(
      'still answers readings and vouchers when %s fail (also a synchronous throw)',
      async (_caso, fallan) => {
        jest
          .spyOn(Logger.prototype, 'error')
          .mockImplementation(() => undefined);
        inquilinoModel.findOne.mockReturnValue(
          lean({ _id: ESTADIA, unidad: UNIDAD, fechaSalida: null }),
        );
        const medicion = {
          _id: new Types.ObjectId(),
          fechaRegistro: new Date(),
        };
        const voucher = { _id: new Types.ObjectId(), estado: 'pendiente' };
        calculoModel.find.mockReturnValue(consulta([medicion]));
        voucherModel.find.mockReturnValue(consulta([voucher]));
        comprobanteModel.find.mockImplementation(
          ({ tipo }: { tipo: string }) => {
            if (!fallan.includes(tipo)) return consulta([]);
            if (tipo === 'servicios') throw new Error('sync');
            const q = consulta([]);
            q.lean.mockRejectedValue(new Error('timeout'));
            return q;
          },
        );

        await expect(
          service.cargasDeEstadia('12345678', 'ana@x.com'),
        ).resolves.toEqual({
          mediciones: [medicion],
          vouchers: [voucher],
          recibosAlquiler: [],
          recibosServicios: [],
        });
      },
    );
  });
});
