import {
  BadRequestException,
  ConflictException,
  NotFoundException,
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

const duplicateKeyOn = (field: string) =>
  Object.assign(new Error('E11000 duplicate key error'), {
    code: 11000,
    keyPattern: { [field]: 1 },
  });

/** A loaded mongoose document: plain fields plus a `save` that resolves to itself. */
function doc<T extends object>(fields: T) {
  const document = { ...fields, save: jest.fn() };
  document.save.mockResolvedValue(document);
  return document;
}

const UNIDAD_ID = new Types.ObjectId().toString();
const SEDE_ID = new Types.ObjectId();
const DATOS = {
  nombre: 'Jennifer',
  apellido: 'Martínez',
  dni: '12.345.678',
  email: 'Jennifer@Example.com',
};

describe('InquilinosService', () => {
  let service: InquilinosService;
  const inquilinoModel = {
    create: jest.fn(),
    findById: jest.fn(),
    find: jest.fn(),
    exists: jest.fn(),
  };
  const unidadModel = { findById: jest.fn(), find: jest.fn() };
  const sedeModel = { findById: jest.fn() };
  // A DNI change also looks for accounts (SPEC 05); none here.
  const userModel = {
    exists: jest.fn(),
    findOne: jest.fn(),
    updateOne: jest.fn(),
  };

  const unidadActiva = () => {
    unidadModel.findById.mockResolvedValue({
      _id: UNIDAD_ID,
      sede: SEDE_ID,
      activa: true,
    });
    sedeModel.findById.mockResolvedValue({ _id: SEDE_ID, activa: true });
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-20T15:00:00Z'));
    const moduleRef = await Test.createTestingModule({
      providers: [
        InquilinosService,
        { provide: getModelToken(Inquilino.name), useValue: inquilinoModel },
        { provide: getModelToken(Unidad.name), useValue: unidadModel },
        { provide: getModelToken(Sede.name), useValue: sedeModel },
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
    inquilinoModel.create.mockImplementation((data: object) =>
      Promise.resolve({ _id: 'i1', ...data }),
    );
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  describe('crear', () => {
    it('stores the tenant with the normalized DNI and today as move-in date', async () => {
      unidadActiva();

      await service.crear(UNIDAD_ID, DATOS);

      expect(inquilinoModel.create).toHaveBeenCalledWith({
        nombre: 'Jennifer',
        apellido: 'Martínez',
        dni: '12.345.678',
        dniNormalizado: '12345678',
        email: 'jennifer@example.com',
        email2: undefined,
        sede: SEDE_ID,
        unidad: UNIDAD_ID,
        fechaEntrada: new Date('2026-12-20T00:00:00.000Z'),
        fechaSalida: null,
      });
    });

    it('uses the given move-in date and second email', async () => {
      unidadActiva();

      await service.crear(UNIDAD_ID, {
        ...DATOS,
        email2: 'Otro@Example.com',
        fechaEntrada: '2025-03-01',
      });

      expect(inquilinoModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          email2: 'otro@example.com',
          fechaEntrada: new Date('2025-03-01T00:00:00.000Z'),
        }),
      );
    });

    it('treats an empty second email as none', async () => {
      unidadActiva();

      await service.crear(UNIDAD_ID, { ...DATOS, email2: '' });

      expect(inquilinoModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ email2: undefined }),
      );
    });

    it('answers 400 when the second email equals the first, ignoring case', async () => {
      unidadActiva();

      await expect(
        service.crear(UNIDAD_ID, { ...DATOS, email2: 'jennifer@example.COM' }),
      ).rejects.toThrow(
        new BadRequestException(
          'El segundo correo debe ser distinto del primero',
        ),
      );
      expect(inquilinoModel.create).not.toHaveBeenCalled();
    });

    it('answers 400 when the DNI has no characters left after normalizing', async () => {
      unidadActiva();

      await expect(
        service.crear(UNIDAD_ID, { ...DATOS, dni: '. - .' }),
      ).rejects.toThrow(new BadRequestException('El DNI no es válido'));
    });

    it('answers 404 when the unit does not exist', async () => {
      unidadModel.findById.mockResolvedValue(null);

      await expect(service.crear(UNIDAD_ID, DATOS)).rejects.toThrow(
        new NotFoundException('Unidad no encontrada'),
      );
    });

    it('answers 409 when the unit is inactive', async () => {
      unidadModel.findById.mockResolvedValue({ sede: SEDE_ID, activa: false });
      sedeModel.findById.mockResolvedValue({ activa: true });

      await expect(service.crear(UNIDAD_ID, DATOS)).rejects.toThrow(
        new ConflictException('La unidad está inactiva'),
      );
      expect(inquilinoModel.create).not.toHaveBeenCalled();
    });

    it('answers 409 when the sede is inactive', async () => {
      unidadModel.findById.mockResolvedValue({ sede: SEDE_ID, activa: true });
      sedeModel.findById.mockResolvedValue({ activa: false });

      await expect(service.crear(UNIDAD_ID, DATOS)).rejects.toThrow(
        new ConflictException('La sede está inactiva'),
      );
    });

    it('answers 409 when the unit already has a current tenant', async () => {
      unidadActiva();
      inquilinoModel.create.mockRejectedValue(duplicateKeyOn('unidad'));

      await expect(service.crear(UNIDAD_ID, DATOS)).rejects.toThrow(
        new ConflictException('La unidad ya tiene un inquilino'),
      );
    });

    it('answers 409 when another current tenant has the same DNI', async () => {
      unidadActiva();
      inquilinoModel.create.mockRejectedValue(duplicateKeyOn('dniNormalizado'));

      await expect(service.crear(UNIDAD_ID, DATOS)).rejects.toThrow(
        new ConflictException('Ya hay un inquilino vigente con ese DNI'),
      );
    });
  });

  describe('actualizar', () => {
    const vigente = () =>
      doc({
        nombre: 'Jennifer',
        apellido: 'Martínez',
        dni: '12345678',
        dniNormalizado: '12345678',
        email: 'jennifer@example.com',
        email2: 'otro@example.com' as string | undefined,
        fechaEntrada: new Date('2025-03-01T00:00:00.000Z'),
        fechaSalida: null as Date | null,
      });

    it('answers 404 when the tenant does not exist', async () => {
      inquilinoModel.findById.mockResolvedValue(null);

      await expect(service.actualizar('id', { nombre: 'X' })).rejects.toThrow(
        new NotFoundException('Inquilino no encontrado'),
      );
    });

    it('answers 409 for a stay that already ended', async () => {
      const cerrada = vigente();
      cerrada.fechaSalida = new Date('2026-01-01T00:00:00.000Z');
      inquilinoModel.findById.mockResolvedValue(cerrada);

      await expect(service.actualizar('id', { nombre: 'X' })).rejects.toThrow(
        new ConflictException('La estadía ya terminó'),
      );
      expect(cerrada.save).not.toHaveBeenCalled();
    });

    it('updates the given fields, normalizing DNI and emails', async () => {
      const inquilino = vigente();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      const updated = await service.actualizar('id', {
        apellido: 'Martinez Paz',
        dni: '30-111-222',
        email: 'NUEVO@example.com',
        fechaEntrada: '2025-02-15',
      });

      expect(updated).toMatchObject({
        nombre: 'Jennifer',
        apellido: 'Martinez Paz',
        dni: '30-111-222',
        dniNormalizado: '30111222',
        email: 'nuevo@example.com',
        email2: 'otro@example.com',
        fechaEntrada: new Date('2025-02-15T00:00:00.000Z'),
      });
      expect(inquilino.save).toHaveBeenCalled();
    });

    it('removes the second email when it is sent empty', async () => {
      const inquilino = vigente();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      const updated = await service.actualizar('id', { email2: '' });

      expect(updated.email2).toBeUndefined();
    });

    it('answers 400 when the edit makes both emails equal', async () => {
      inquilinoModel.findById.mockResolvedValue(vigente());

      await expect(
        service.actualizar('id', { email: 'OTRO@example.com' }),
      ).rejects.toThrow(
        new BadRequestException(
          'El segundo correo debe ser distinto del primero',
        ),
      );
    });

    it('answers 400 when the new first email equals the current second one', async () => {
      const inquilino = vigente();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await expect(
        service.actualizar('id', { email: 'X@x.com', email2: 'x@x.com' }),
      ).rejects.toThrow(
        new BadRequestException(
          'El segundo correo debe ser distinto del primero',
        ),
      );
      expect(inquilino.save).not.toHaveBeenCalled();
    });

    it('answers 409 when the new DNI belongs to another current tenant', async () => {
      const inquilino = vigente();
      inquilino.save.mockRejectedValue(duplicateKeyOn('dniNormalizado'));
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await expect(
        service.actualizar('id', { dni: '99999999' }),
      ).rejects.toThrow(
        new ConflictException('Ya hay un inquilino vigente con ese DNI'),
      );
    });
  });

  describe('liberar', () => {
    const vigente = () =>
      doc({
        fechaEntrada: new Date('2025-03-01T00:00:00.000Z'),
        fechaSalida: null as Date | null,
      });

    it('closes the stay today by default', async () => {
      const inquilino = vigente();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      const closed = await service.liberar('id', {});

      expect(closed.fechaSalida).toEqual(new Date('2026-12-20T00:00:00.000Z'));
      expect(inquilino.save).toHaveBeenCalled();
    });

    it('closes the stay on the given date, which may equal the move-in date', async () => {
      const inquilino = vigente();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      const closed = await service.liberar('id', { fechaSalida: '2025-03-01' });

      expect(closed.fechaSalida).toEqual(new Date('2025-03-01T00:00:00.000Z'));
    });

    it('answers 400 when the move-out date is before the move-in date', async () => {
      const inquilino = vigente();
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await expect(
        service.liberar('id', { fechaSalida: '2025-02-28' }),
      ).rejects.toThrow(
        new BadRequestException(
          'La fecha de salida no puede ser anterior a la de entrada',
        ),
      );
      expect(inquilino.save).not.toHaveBeenCalled();
    });

    it('answers 409 when the stay already ended', async () => {
      const cerrada = vigente();
      cerrada.fechaSalida = new Date('2026-01-01T00:00:00.000Z');
      inquilinoModel.findById.mockResolvedValue(cerrada);

      await expect(service.liberar('id', {})).rejects.toThrow(
        new ConflictException('La estadía ya terminó'),
      );
    });

    it('answers 404 when the tenant does not exist', async () => {
      inquilinoModel.findById.mockResolvedValue(null);

      await expect(service.liberar('id', {})).rejects.toThrow(
        new NotFoundException('Inquilino no encontrado'),
      );
    });
  });

  describe('queries used by SedesService', () => {
    it('vigentes returns only current stays', async () => {
      const lean = jest.fn().mockResolvedValue([{ _id: 'i1' }]);
      inquilinoModel.find.mockReturnValue({ lean });

      await expect(service.vigentes()).resolves.toEqual([{ _id: 'i1' }]);
      expect(inquilinoModel.find).toHaveBeenCalledWith({ fechaSalida: null });
    });

    it('unidadOcupada checks for a current stay in the unit', async () => {
      inquilinoModel.exists.mockResolvedValue({ _id: 'i1' });

      await expect(service.unidadOcupada(UNIDAD_ID)).resolves.toBe(true);
      expect(inquilinoModel.exists).toHaveBeenCalledWith({
        unidad: UNIDAD_ID,
        fechaSalida: null,
      });
    });

    it('sedeOcupada checks every unit of the sede', async () => {
      const units = [new Types.ObjectId(), new Types.ObjectId()];
      unidadModel.find.mockReturnValue({
        distinct: jest.fn().mockResolvedValue(units),
      });
      inquilinoModel.exists.mockResolvedValue(null);

      await expect(service.sedeOcupada('s1')).resolves.toBe(false);
      expect(unidadModel.find).toHaveBeenCalledWith({ sede: 's1' });
      expect(inquilinoModel.exists).toHaveBeenCalledWith({
        unidad: { $in: units },
        fechaSalida: null,
      });
    });
  });
});
