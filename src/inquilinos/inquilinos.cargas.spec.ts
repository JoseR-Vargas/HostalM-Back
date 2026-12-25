import {
  BadRequestException,
  ConflictException,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { Sede } from '../sedes/schemas/sede.schema';
import { Unidad } from '../sedes/schemas/unidad.schema';
import { InquilinosService } from './inquilinos.service';
import { Inquilino } from './schemas/inquilino.schema';
import { CalculoMedidor } from '../calculos-medidor/schemas/calculo-medidor.schema';
import { Voucher } from '../vouchers/schemas/voucher.schema';
import { ComprobanteEnviado } from '../comprobantes/schemas/comprobante-enviado.schema';

/** SPEC 19: sent receipts, unused by these tests. */
const comprobanteModelStub = {};

/** A mongoose query resolved by `lean`. */
const lean = (value: unknown) => ({ lean: () => Promise.resolve(value) });

const ESTADIA = new Types.ObjectId();
const UNIDAD = new Types.ObjectId();
const CUENTA = new Types.ObjectId();

const estadia = (fields: object = {}) => ({
  _id: ESTADIA,
  nombre: 'Jennifer',
  apellido: 'Martínez',
  dni: '12.345.678',
  dniNormalizado: '12345678',
  email: 'jennifer@example.com',
  unidad: UNIDAD as Types.ObjectId | null,
  fechaSalida: null as Date | null,
  ...fields,
});

const CARGA = {
  inquilino: ESTADIA,
  unidad: UNIDAD,
  nombre: 'Jennifer',
  apellido: 'Martínez',
  dni: '12.345.678',
  email: 'jennifer@example.com',
  identificador: '4',
  lecturaCorregida: null,
};

describe('InquilinosService.estadiaParaCargar (SPEC 08)', () => {
  let service: InquilinosService;
  const inquilinoModel = { findById: jest.fn(), findOne: jest.fn() };
  const unidadModel = { findById: jest.fn() };
  const userModel = { findById: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        InquilinosService,
        { provide: getModelToken(Inquilino.name), useValue: inquilinoModel },
        { provide: getModelToken(Unidad.name), useValue: unidadModel },
        { provide: getModelToken(Sede.name), useValue: {} },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(Voucher.name), useValue: {} },
        { provide: getModelToken(CalculoMedidor.name), useValue: {} },
        {
          provide: getModelToken(ComprobanteEnviado.name),
          useValue: comprobanteModelStub,
        },
      ],
    }).compile();
    service = moduleRef.get(InquilinosService);
    unidadModel.findById.mockReturnValue(
      lean({ _id: UNIDAD, identificador: '4' }),
    );
  });

  const cuenta = (fields: object = {}) =>
    userModel.findById.mockReturnValue(
      lean({
        _id: CUENTA,
        role: 'inquilino',
        isActive: true,
        dniNormalizado: '12345678',
        email: 'jennifer@example.com',
        ...fields,
      }),
    );
  const comoInquilino = () =>
    service.estadiaParaCargar({ sub: CUENTA.toString(), role: 'inquilino' });
  const comoAdmin = (inquilinoId?: unknown) =>
    service.estadiaParaCargar({ sub: 'admin', role: 'admin' }, inquilinoId);

  describe('tenant token', () => {
    it('returns the current confirmed stay found by the account DNI and email', async () => {
      cuenta();
      inquilinoModel.findOne.mockReturnValue(lean(estadia()));

      await expect(comoInquilino()).resolves.toEqual(CARGA);
      expect(inquilinoModel.findOne).toHaveBeenCalledWith({
        dniNormalizado: '12345678',
        email: 'jennifer@example.com',
        fechaSalida: null,
      });
    });

    it('answers 409 to a pending tenant', async () => {
      cuenta();
      inquilinoModel.findOne.mockReturnValue(lean(estadia({ unidad: null })));

      await expect(comoInquilino()).rejects.toThrow(
        new ConflictException('Necesitás una unidad asignada para cargar'),
      );
    });

    it('answers 409 without a current stay (also when the email does not match)', async () => {
      cuenta();
      inquilinoModel.findOne.mockReturnValue(lean(null));

      await expect(comoInquilino()).rejects.toThrow(
        new ConflictException('Necesitás una unidad asignada para cargar'),
      );
    });

    it('answers 409 to an account without a DNI, without searching by an empty one', async () => {
      cuenta({ dniNormalizado: undefined });

      await expect(comoInquilino()).rejects.toThrow(
        new ConflictException('Necesitás una unidad asignada para cargar'),
      );
      expect(inquilinoModel.findOne).not.toHaveBeenCalled();
    });

    it.each([
      ['a deleted account', null],
      ['an inactive account', { role: 'inquilino', isActive: false }],
    ])('answers 401 to %s', async (_label, account) => {
      userModel.findById.mockReturnValue(lean(account));

      await expect(comoInquilino()).rejects.toThrow(UnauthorizedException);
      expect(inquilinoModel.findOne).not.toHaveBeenCalled();
    });
  });

  describe('tenant token with someone else’s inquilinoId', () => {
    it('still uploads for its own stay and never reads the given one', async () => {
      cuenta();
      inquilinoModel.findOne.mockReturnValue(lean(estadia()));

      await expect(
        service.estadiaParaCargar(
          { sub: CUENTA.toString(), role: 'inquilino' },
          new Types.ObjectId().toString(),
        ),
      ).resolves.toEqual(CARGA);
      expect(inquilinoModel.findById).not.toHaveBeenCalled();
    });

    it('treats any non-admin role as a tenant (an unknown account answers 401)', async () => {
      userModel.findById.mockReturnValue(lean(null));

      await expect(
        service.estadiaParaCargar(
          { sub: 'x', role: 'user' },
          ESTADIA.toString(),
        ),
      ).rejects.toThrow(UnauthorizedException);
      expect(inquilinoModel.findById).not.toHaveBeenCalled();
    });
  });

  describe('lecturaCorregida (SPEC 17)', () => {
    it('returns the stay correction, for the reading chain', async () => {
      const correccion = {
        valor: 2.45,
        motivo: 'Mal cargada',
        fecha: new Date(),
      };
      inquilinoModel.findById.mockReturnValue(
        lean(estadia({ lecturaCorregida: correccion })),
      );
      await expect(comoAdmin(ESTADIA.toString())).resolves.toEqual({
        ...CARGA,
        lecturaCorregida: correccion,
      });
    });
  });

  describe('admin token', () => {
    it('accepts an inquilinoId with surrounding spaces', async () => {
      inquilinoModel.findById.mockReturnValue(lean(estadia()));

      await expect(comoAdmin(` ${ESTADIA.toString()} `)).resolves.toEqual(
        CARGA,
      );
      expect(inquilinoModel.findById).toHaveBeenCalledWith(ESTADIA.toString());
    });

    it('returns the current confirmed stay of inquilinoId', async () => {
      inquilinoModel.findById.mockReturnValue(lean(estadia()));

      await expect(comoAdmin(ESTADIA.toString())).resolves.toEqual(CARGA);
      expect(inquilinoModel.findById).toHaveBeenCalledWith(ESTADIA.toString());
    });

    it.each([[undefined], [''], ['   ']])(
      'answers 400 without inquilinoId (%p)',
      async (inquilinoId) => {
        await expect(comoAdmin(inquilinoId)).rejects.toThrow(
          new BadRequestException('Elegí el inquilino'),
        );
      },
    );

    it.each([['no-es-un-id'], [['64b7f0c2a1b2c3d4e5f60718']]])(
      'answers 400 to an invalid id (%p)',
      async (inquilinoId) => {
        await expect(comoAdmin(inquilinoId)).rejects.toThrow(
          new BadRequestException('Id inválido'),
        );
        expect(inquilinoModel.findById).not.toHaveBeenCalled();
      },
    );

    it('answers 404, 409 for a closed stay and 409 for a pending one', async () => {
      inquilinoModel.findById
        .mockReturnValueOnce(lean(null))
        .mockReturnValueOnce(lean(estadia({ fechaSalida: new Date() })))
        .mockReturnValueOnce(lean(estadia({ unidad: null })));

      await expect(comoAdmin(ESTADIA.toString())).rejects.toThrow(
        new NotFoundException('Inquilino no encontrado'),
      );
      await expect(comoAdmin(ESTADIA.toString())).rejects.toThrow(
        new ConflictException('La estadía ya terminó'),
      );
      await expect(comoAdmin(ESTADIA.toString())).rejects.toThrow(
        new ConflictException('Necesitás una unidad asignada para cargar'),
      );
    });
  });
});
