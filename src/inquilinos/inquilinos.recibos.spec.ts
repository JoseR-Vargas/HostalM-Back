import { NotFoundException } from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { CalculoMedidor } from '../calculos-medidor/schemas/calculo-medidor.schema';
import { leerComprobante } from '../comprobantes/comprobantes.storage';
import { ComprobanteEnviado } from '../comprobantes/schemas/comprobante-enviado.schema';
import { Sede } from '../sedes/schemas/sede.schema';
import { Unidad } from '../sedes/schemas/unidad.schema';
import { Voucher } from '../vouchers/schemas/voucher.schema';
import { InquilinosService } from './inquilinos.service';
import { Inquilino } from './schemas/inquilino.schema';

jest.mock('../comprobantes/comprobantes.storage', () => ({
  leerComprobante: jest.fn(),
  borrarComprobante: jest.fn(),
}));

const leer = jest.mocked(leerComprobante);

const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) });

const ESTADIA = new Types.ObjectId();
const UNIDAD = new Types.ObjectId();
const RECIBO = new Types.ObjectId();
const ARCHIVO = new Types.ObjectId();
const PDF = Buffer.from('%PDF-1.4 recibo');
const NO_ENCONTRADO = new NotFoundException('Recibo no encontrado');

describe('InquilinosService.reciboDeCuenta (SPEC 19)', () => {
  let service: InquilinosService;
  const db = { name: 'test-db' };
  const inquilinoModel = { findOne: jest.fn(), db };
  const comprobanteModel = { findOne: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        InquilinosService,
        { provide: getModelToken(Inquilino.name), useValue: inquilinoModel },
        { provide: getModelToken(Unidad.name), useValue: {} },
        { provide: getModelToken(Sede.name), useValue: {} },
        { provide: getModelToken(User.name), useValue: {} },
        { provide: getModelToken(Voucher.name), useValue: {} },
        { provide: getModelToken(CalculoMedidor.name), useValue: {} },
        {
          provide: getModelToken(ComprobanteEnviado.name),
          useValue: comprobanteModel,
        },
      ],
    }).compile();
    service = moduleRef.get(InquilinosService);
    inquilinoModel.findOne.mockReturnValue(
      lean({ _id: ESTADIA, unidad: UNIDAD, fechaSalida: null }),
    );
  });

  const recibo = (id: string = RECIBO.toString()) =>
    service.reciboDeCuenta('12345678', 'ana@x.com', id);

  it('returns the PDF of a receipt of the current confirmed stay', async () => {
    comprobanteModel.findOne.mockReturnValue(
      lean({ _id: RECIBO, archivoId: ARCHIVO }),
    );
    leer.mockResolvedValue(PDF);

    await expect(recibo()).resolves.toEqual({
      pdf: PDF,
      nombre: `recibo-${RECIBO.toString()}.pdf`,
    });
    expect(inquilinoModel.findOne).toHaveBeenCalledWith({
      dniNormalizado: '12345678',
      email: 'ana@x.com',
      fechaSalida: null,
    });
    expect(comprobanteModel.findOne).toHaveBeenCalledWith({
      _id: RECIBO.toString(),
      inquilino: ESTADIA,
    });
    expect(leer).toHaveBeenCalledWith(db, ARCHIVO);
  });

  it.each([['no-es-un-id'], ['abcdefghijkl'], ['']])(
    'answers 404 to an invalid id without reading (%p)',
    async (id) => {
      await expect(recibo(id)).rejects.toThrow(NO_ENCONTRADO);
      expect(comprobanteModel.findOne).not.toHaveBeenCalled();
    },
  );

  it('answers 404 for a receipt of another stay (not found for this stay)', async () => {
    comprobanteModel.findOne.mockReturnValue(lean(null));
    await expect(recibo()).rejects.toThrow(NO_ENCONTRADO);
    expect(leer).not.toHaveBeenCalled();
  });

  it('answers 404 for a pending stay or without a current stay', async () => {
    inquilinoModel.findOne
      .mockReturnValueOnce(lean({ _id: ESTADIA, unidad: null }))
      .mockReturnValueOnce(lean(null));
    await expect(recibo()).rejects.toThrow(NO_ENCONTRADO);
    await expect(recibo()).rejects.toThrow(NO_ENCONTRADO);
    expect(comprobanteModel.findOne).not.toHaveBeenCalled();
  });

  it('answers 404 when the file is gone from GridFS', async () => {
    comprobanteModel.findOne.mockReturnValue(
      lean({ _id: RECIBO, archivoId: ARCHIVO }),
    );
    leer.mockResolvedValue(null);
    await expect(recibo()).rejects.toThrow(NO_ENCONTRADO);
  });

  it('never searches with an empty DNI', async () => {
    await expect(
      service.reciboDeCuenta('', 'ana@x.com', RECIBO.toString()),
    ).rejects.toThrow(NO_ENCONTRADO);
    expect(inquilinoModel.findOne).not.toHaveBeenCalled();
  });
});
