import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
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

/** SPEC 19: sent receipts, unused by these tests. */
const comprobanteModelStub = {};

const ID = new Types.ObjectId().toString();
const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) });

describe('InquilinosService lectura anterior (SPEC 17)', () => {
  let service: InquilinosService;
  const inquilinoModel = { findById: jest.fn(), updateOne: jest.fn() };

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
          useValue: comprobanteModelStub,
        },
      ],
    }).compile();
    service = moduleRef.get(InquilinosService);
    inquilinoModel.updateOne.mockResolvedValue({ modifiedCount: 1 });
  });

  const estadia = (fields: object = {}) =>
    inquilinoModel.findById.mockReturnValue(
      lean({
        _id: ID,
        unidad: new Types.ObjectId(),
        fechaSalida: null,
        ...fields,
      }),
    );

  describe('corregirLecturaAnterior', () => {
    it('stores the value, the trimmed reason and the date for the next reading', async () => {
      estadia();
      const ahora = new Date('2026-12-22T10:00:00.000Z');

      await expect(
        service.corregirLecturaAnterior(
          ID,
          { valor: 2.45, motivo: '  Lectura mal cargada  ' },
          ahora,
        ),
      ).resolves.toEqual({
        lecturaCorregida: {
          valor: 2.45,
          motivo: 'Lectura mal cargada',
          fecha: ahora,
        },
      });
      expect(inquilinoModel.updateOne).toHaveBeenCalledWith(
        { _id: ID },
        {
          $set: {
            lecturaCorregida: {
              valor: 2.45,
              motivo: 'Lectura mal cargada',
              fecha: ahora,
            },
          },
        },
      );
    });

    it('accepts zero', async () => {
      estadia();
      await expect(
        service.corregirLecturaAnterior(ID, {
          valor: 0,
          motivo: 'Medidor nuevo',
        }),
      ).resolves.toMatchObject({ lecturaCorregida: { valor: 0 } });
    });

    it.each([[-1], ['2.45'], [Number.NaN], [Infinity], [undefined], [null]])(
      'answers 400 Ingresá una lectura válida for %p',
      async (valor) => {
        estadia();
        await expect(
          service.corregirLecturaAnterior(ID, { valor, motivo: 'Motivo' }),
        ).rejects.toThrow(
          new BadRequestException('Ingresá una lectura válida'),
        );
        expect(inquilinoModel.updateOne).not.toHaveBeenCalled();
      },
    );

    it.each([[undefined], [''], ['ab'], ['   ab   '], [42], ['x'.repeat(201)]])(
      'answers 400 Escribí el motivo de la corrección for %p',
      async (motivo) => {
        estadia();
        await expect(
          service.corregirLecturaAnterior(ID, { valor: 1, motivo }),
        ).rejects.toThrow(
          new BadRequestException('Escribí el motivo de la corrección'),
        );
        expect(inquilinoModel.updateOne).not.toHaveBeenCalled();
      },
    );

    it('answers 404, and 409 for a closed or a pending stay', async () => {
      inquilinoModel.findById.mockReturnValue(lean(null));
      await expect(
        service.corregirLecturaAnterior(ID, { valor: 1, motivo: 'Motivo' }),
      ).rejects.toThrow(NotFoundException);

      estadia({ fechaSalida: new Date() });
      await expect(
        service.corregirLecturaAnterior(ID, { valor: 1, motivo: 'Motivo' }),
      ).rejects.toThrow(new ConflictException('La estadía ya terminó'));

      estadia({ unidad: null });
      await expect(
        service.corregirLecturaAnterior(ID, { valor: 1, motivo: 'Motivo' }),
      ).rejects.toThrow(
        new ConflictException('Necesitás una unidad asignada para cargar'),
      );
      expect(inquilinoModel.updateOne).not.toHaveBeenCalled();
    });
  });

  describe('consumirLecturaCorregida', () => {
    it('claims only the correction that was read (same date) and says whether it got it', async () => {
      const fecha = new Date('2026-12-22T10:00:00.000Z');
      await expect(
        service.consumirLecturaCorregida(new Types.ObjectId(ID), fecha),
      ).resolves.toBe(true);
      expect(inquilinoModel.updateOne).toHaveBeenCalledWith(
        { _id: new Types.ObjectId(ID), 'lecturaCorregida.fecha': fecha },
        { $set: { lecturaCorregida: null } },
      );

      inquilinoModel.updateOne.mockResolvedValue({ modifiedCount: 0 });
      await expect(
        service.consumirLecturaCorregida(new Types.ObjectId(ID), fecha),
      ).resolves.toBe(false);
    });
  });

  describe('restaurarLecturaCorregida', () => {
    it('puts a claimed correction back only while no other one was set', async () => {
      const correccion = { valor: 3, motivo: 'Mal', fecha: new Date() };
      await service.restaurarLecturaCorregida(
        new Types.ObjectId(ID),
        correccion,
      );
      expect(inquilinoModel.updateOne).toHaveBeenCalledWith(
        { _id: new Types.ObjectId(ID), lecturaCorregida: null },
        { $set: { lecturaCorregida: correccion } },
      );
    });
  });
});
