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
    it('clears only the correction that was used (same date)', async () => {
      const fecha = new Date('2026-12-22T10:00:00.000Z');
      await service.consumirLecturaCorregida(new Types.ObjectId(ID), fecha);
      expect(inquilinoModel.updateOne).toHaveBeenCalledWith(
        { _id: new Types.ObjectId(ID), 'lecturaCorregida.fecha': fecha },
        { $set: { lecturaCorregida: null } },
      );
    });
  });
});
