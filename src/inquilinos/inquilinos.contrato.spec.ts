import { BadRequestException } from '@nestjs/common';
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

const VENCIMIENTO_ANTERIOR =
  'El vencimiento del contrato debe ser posterior a la fecha de registro';

/** A loaded mongoose document: plain fields plus a `save` that resolves to itself. */
function doc<T extends object>(fields: T) {
  const document = { ...fields, save: jest.fn() };
  document.save.mockResolvedValue(document);
  return document;
}

const ID = new Types.ObjectId().toString();
const estadia = (fields: Record<string, unknown> = {}) =>
  doc({
    _id: ID,
    nombre: 'Jennifer',
    apellido: 'Martínez',
    dni: '12.345.678',
    dniNormalizado: '12345678',
    email: 'jennifer@example.com',
    sede: new Types.ObjectId(),
    unidad: new Types.ObjectId(),
    fechaEntrada: new Date('2026-12-01T00:00:00.000Z'),
    fechaSalida: null,
    fechaVencimientoContrato: null as Date | null,
    contrato: null as {
      fileId: Types.ObjectId;
      tamano: number;
      subidoEn: Date;
    } | null,
    ...fields,
  });

/** A mongoose query: chainable `sort`, resolved by `lean`. */
interface FakeQuery {
  sort: jest.Mock<FakeQuery>;
  lean: jest.Mock<Promise<unknown>>;
}
const query = (value: unknown): FakeQuery => {
  const q: FakeQuery = {
    sort: jest.fn((): FakeQuery => q),
    lean: jest.fn(() => Promise.resolve(value)),
  };
  return q;
};

const SUBIDO_EN = new Date('2026-12-23T10:00:00.000Z');
const conContrato = {
  fechaVencimientoContrato: new Date('2027-12-01T00:00:00.000Z'),
  contrato: { fileId: new Types.ObjectId(), tamano: 2048, subidoEn: SUBIDO_EN },
};

describe('InquilinosService — contract (SPEC 17)', () => {
  let service: InquilinosService;
  const inquilinoModel = {
    findById: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    exists: jest.fn(),
    deleteOne: jest.fn(),
    deleteMany: jest.fn(),
  };
  const userModel = {
    find: jest.fn(),
    findOne: jest.fn(),
    exists: jest.fn(),
    updateOne: jest.fn(),
    deleteOne: jest.fn(),
  };
  const unidadModel = { findById: jest.fn(), find: jest.fn() };
  const sedeModel = { findById: jest.fn(), find: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        InquilinosService,
        { provide: getModelToken(Inquilino.name), useValue: inquilinoModel },
        { provide: getModelToken(Unidad.name), useValue: unidadModel },
        { provide: getModelToken(Sede.name), useValue: sedeModel },
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: getModelToken(Voucher.name), useValue: {} },
        { provide: getModelToken(CalculoMedidor.name), useValue: {} },
      ],
    }).compile();
    service = moduleRef.get(InquilinosService);
  });

  describe('actualizar: contract expiry (plan step 2)', () => {
    it('saves the expiry as midnight UTC', async () => {
      const inquilino = estadia();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await service.actualizar(ID, { fechaVencimientoContrato: '2027-12-01' });

      expect(inquilino.fechaVencimientoContrato).toEqual(
        new Date('2027-12-01T00:00:00.000Z'),
      );
      expect(inquilino.save).toHaveBeenCalled();
    });

    it('clears the expiry with null', async () => {
      const inquilino = estadia({
        fechaVencimientoContrato: new Date('2027-12-01T00:00:00.000Z'),
      });
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await service.actualizar(ID, { fechaVencimientoContrato: null });

      expect(inquilino.fechaVencimientoContrato).toBeNull();
      expect(inquilino.save).toHaveBeenCalled();
    });

    it.each([
      ['the same day as', '2026-12-01'],
      ['before', '2026-11-30'],
    ])(
      'answers 400 for an expiry %s the registration date, without saving',
      async (_caso, fecha) => {
        const inquilino = estadia();
        inquilinoModel.findById.mockResolvedValue(inquilino);

        const result = service.actualizar(ID, {
          fechaVencimientoContrato: fecha,
        });

        await expect(result).rejects.toThrow(
          new BadRequestException(VENCIMIENTO_ANTERIOR),
        );
        expect(inquilino.save).not.toHaveBeenCalled();
      },
    );

    it('answers 400 when the registration date moves onto or after a stored expiry', async () => {
      const inquilino = estadia({
        fechaVencimientoContrato: new Date('2027-01-10T00:00:00.000Z'),
      });
      inquilinoModel.findById.mockResolvedValue(inquilino);

      const result = service.actualizar(ID, { fechaEntrada: '2027-01-10' });

      await expect(result).rejects.toThrow(
        new BadRequestException(VENCIMIENTO_ANTERIOR),
      );
      expect(inquilino.save).not.toHaveBeenCalled();
    });

    it('still changes the registration date of a stay without expiry', async () => {
      const inquilino = estadia();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await service.actualizar(ID, { fechaEntrada: '2030-01-01' });

      expect(inquilino.fechaEntrada).toEqual(
        new Date('2030-01-01T00:00:00.000Z'),
      );
      expect(inquilino.fechaVencimientoContrato).toBeNull();
      expect(inquilino.save).toHaveBeenCalled();
    });
  });

  describe('listar and perfilPorDni: contract fields (plan step 3)', () => {
    const lean = (fields: Record<string, unknown>) => {
      // Plain lean objects, without the `save` of `doc`.
      const plain: Record<string, unknown> = { ...estadia(fields) };
      delete plain.save;
      return plain;
    };
    const sinRelaciones = () => {
      sedeModel.find.mockReturnValue(query([]));
      unidadModel.find.mockReturnValue(query([]));
      userModel.find.mockReturnValue(query([]));
    };

    it('lists the expiry as YYYY-MM-DD and the contract without its file id', async () => {
      inquilinoModel.find.mockReturnValue(query([lean(conContrato)]));
      sinRelaciones();

      const [fila] = await service.listar();

      expect(fila.fechaVencimientoContrato).toBe('2027-12-01');
      expect(fila.contrato).toEqual({ tamano: 2048, subidoEn: SUBIDO_EN });
      expect(JSON.stringify(fila)).not.toContain('fileId');
    });

    it('lists null expiry and contract for a stay without them, keeping the other fields', async () => {
      inquilinoModel.find.mockReturnValue(query([lean({})]));
      sinRelaciones();

      const [fila] = await service.listar();

      expect(fila).toMatchObject({
        nombre: 'Jennifer',
        dni: '12.345.678',
        fechaEntrada: new Date('2026-12-01T00:00:00.000Z'),
        estado: 'confirmado',
        fechaVencimientoContrato: null,
        contrato: null,
      });
    });

    it('returns the expiry and the contract (without file id) in the profile', async () => {
      inquilinoModel.findOne.mockReturnValue(query(lean(conContrato)));
      sedeModel.findById.mockReturnValue(query(null));
      unidadModel.findById.mockReturnValue(query(null));

      const perfil = await service.perfilPorDni(
        '12345678',
        'jennifer@example.com',
      );

      expect(perfil.fechaEntrada).toBe('2026-12-01');
      expect(perfil.fechaVencimientoContrato).toBe('2027-12-01');
      expect(perfil.contrato).toEqual({ tamano: 2048, subidoEn: SUBIDO_EN });
      expect(JSON.stringify(perfil)).not.toContain('fileId');
    });

    it('returns null expiry and contract in a profile without a current stay', async () => {
      inquilinoModel.findOne
        .mockReturnValueOnce(query(null))
        .mockReturnValueOnce(
          query(lean({ ...conContrato, fechaSalida: new Date() })),
        );

      const perfil = await service.perfilPorDni(
        '12345678',
        'jennifer@example.com',
      );

      expect(perfil).toMatchObject({
        estado: 'sin_estadia',
        fechaEntrada: null,
        fechaVencimientoContrato: null,
        contrato: null,
      });
    });
  });
});
