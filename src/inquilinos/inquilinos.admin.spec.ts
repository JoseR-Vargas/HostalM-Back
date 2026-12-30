import {
  BadRequestException,
  ConflictException,
  NotFoundException,
} from '@nestjs/common';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { Types } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { Sede } from '../sedes/schemas/sede.schema';
import { Unidad } from '../sedes/schemas/unidad.schema';
import { InquilinosService } from './inquilinos.service';
import { Inquilino } from './schemas/inquilino.schema';
import { CalculoMedidor } from '../calculos-medidor/schemas/calculo-medidor.schema';
import { Voucher } from '../vouchers/schemas/voucher.schema';
import { ComprobanteEnviado } from '../comprobantes/schemas/comprobante-enviado.schema';

/** SPEC 19: no sent receipts; `borrar` reads and deletes them (tested in inquilinos.contrato.spec). */
const comprobanteModelStub = {
  find: () => ({ lean: () => Promise.resolve([]) }),
  deleteMany: () => Promise.resolve({ deletedCount: 0 }),
};

/** A mongoose query: chainable `sort`, resolved by `lean`. */
interface FakeQuery {
  sort: jest.Mock<FakeQuery>;
  lean: jest.Mock<Promise<unknown>>;
  distinct: jest.Mock<Promise<unknown>>;
}
const query = (value: unknown): FakeQuery => {
  const q: FakeQuery = {
    sort: jest.fn((): FakeQuery => q),
    lean: jest.fn(() => Promise.resolve(value)),
    distinct: jest.fn(() => Promise.resolve(value)),
  };
  return q;
};

function doc<T extends object>(fields: T) {
  const document = { ...fields, save: jest.fn() };
  document.save.mockResolvedValue(document);
  return document;
}

const duplicateKeyOn = (field: string) =>
  Object.assign(new Error('E11000 duplicate key error'), {
    code: 11000,
    keyPattern: { [field]: 1 },
  });

const SEDE = new Types.ObjectId();
const OTRA_SEDE = new Types.ObjectId();
const UNIDAD = new Types.ObjectId();
const DATOS = {
  nombre: 'Jennifer',
  apellido: 'Martínez',
  dni: '12.345.678',
  email: 'Jennifer@Example.com',
  sedeId: SEDE.toString(),
};

describe('InquilinosService (SPEC 05)', () => {
  let service: InquilinosService;
  const inquilinoModel = {
    create: jest.fn(),
    findById: jest.fn(),
    find: jest.fn(),
    findOne: jest.fn(),
    exists: jest.fn(),
    deleteOne: jest.fn(),
    deleteMany: jest.fn(),
  };
  const unidadModel = { findById: jest.fn(), find: jest.fn() };
  const sedeModel = { findById: jest.fn(), find: jest.fn() };
  const userModel = {
    find: jest.fn(),
    findOne: jest.fn(),
    exists: jest.fn(),
    updateOne: jest.fn(),
    deleteOne: jest.fn(),
  };

  const sedeActiva = () =>
    sedeModel.findById.mockResolvedValue({ _id: SEDE, activa: true });
  const unidadActiva = (sede = SEDE) =>
    unidadModel.findById.mockResolvedValue({ _id: UNIDAD, sede, activa: true });

  beforeEach(async () => {
    jest.resetAllMocks();
    jest.useFakeTimers().setSystemTime(new Date('2026-12-22T15:00:00Z'));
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

  describe('crearEnSede', () => {
    it('creates a pending stay (no unit) in the sede, today in Argentina', async () => {
      sedeActiva();

      await service.crearEnSede(DATOS);

      expect(inquilinoModel.create).toHaveBeenCalledWith({
        nombre: 'Jennifer',
        apellido: 'Martínez',
        dni: '12.345.678',
        dniNormalizado: '12345678',
        email: 'jennifer@example.com',
        email2: undefined,
        sede: DATOS.sedeId,
        unidad: null,
        fechaEntrada: new Date('2026-12-22T00:00:00.000Z'),
        fechaSalida: null,
      });
    });

    it('creates a confirmed stay when a unit of the sede is given', async () => {
      sedeActiva();
      unidadActiva();

      await service.crearEnSede({
        ...DATOS,
        unidadId: UNIDAD.toString(),
        fechaEntrada: '2026-01-05',
      });

      expect(inquilinoModel.create).toHaveBeenCalledWith(
        expect.objectContaining({
          unidad: UNIDAD.toString(),
          fechaEntrada: new Date('2026-01-05T00:00:00.000Z'),
        }),
      );
    });

    it('answers 404 Sede no encontrada', async () => {
      sedeModel.findById.mockResolvedValue(null);
      await expect(service.crearEnSede(DATOS)).rejects.toThrow(
        new NotFoundException('Sede no encontrada'),
      );
    });

    it('answers 409 when the sede is inactive', async () => {
      sedeModel.findById.mockResolvedValue({ _id: SEDE, activa: false });
      await expect(service.crearEnSede(DATOS)).rejects.toThrow(
        new ConflictException('La sede está inactiva'),
      );
    });

    it('answers 400 when the unit belongs to another sede', async () => {
      sedeActiva();
      unidadActiva(OTRA_SEDE);
      await expect(
        service.crearEnSede({ ...DATOS, unidadId: UNIDAD.toString() }),
      ).rejects.toThrow(
        new BadRequestException('La unidad no pertenece a la sede'),
      );
      expect(inquilinoModel.create).not.toHaveBeenCalled();
    });

    it('answers 404 and 409 for a missing or inactive unit', async () => {
      sedeActiva();
      unidadModel.findById.mockResolvedValue(null);
      await expect(
        service.crearEnSede({ ...DATOS, unidadId: UNIDAD.toString() }),
      ).rejects.toThrow(new NotFoundException('Unidad no encontrada'));

      unidadModel.findById.mockResolvedValue({
        _id: UNIDAD,
        sede: SEDE,
        activa: false,
      });
      await expect(
        service.crearEnSede({ ...DATOS, unidadId: UNIDAD.toString() }),
      ).rejects.toThrow(new ConflictException('La unidad está inactiva'));
    });

    it('translates the unique indexes into the SPEC 03 conflicts', async () => {
      sedeActiva();
      inquilinoModel.create.mockRejectedValue(duplicateKeyOn('dniNormalizado'));
      await expect(service.crearEnSede(DATOS)).rejects.toThrow(
        new ConflictException('Ya hay un inquilino vigente con ese DNI'),
      );
    });
  });

  describe('listar', () => {
    const estadias = [
      {
        _id: 'i1',
        nombre: 'Ana',
        apellido: 'Paz',
        dni: '1',
        dniNormalizado: '1',
        email: 'ana@x.com',
        sede: SEDE,
        unidad: null,
        fechaEntrada: new Date('2026-12-22T00:00:00.000Z'),
      },
      {
        _id: 'i2',
        nombre: 'Bruno',
        apellido: 'Sosa',
        dni: '2',
        dniNormalizado: '2',
        email: 'bruno@x.com',
        email2: 'b2@x.com',
        sede: SEDE,
        unidad: UNIDAD,
        fechaEntrada: new Date('2026-01-01T00:00:00.000Z'),
      },
    ];

    const mockLists = (list: unknown[]) => {
      inquilinoModel.find.mockReturnValue(query(list));
      sedeModel.find.mockReturnValue(
        query([{ _id: SEDE, nombre: 'Hostal Mayelewoo', activa: true }]),
      );
      unidadModel.find.mockReturnValue(
        query([{ _id: UNIDAD, tipo: 'habitacion', identificador: '4' }]),
      );
      // Bruno has an account with his DNI but another email: not linked.
      userModel.find.mockReturnValue(
        query([
          { dniNormalizado: '1', email: 'ana@x.com' },
          { dniNormalizado: '2', email: 'otro@x.com' },
        ]),
      );
    };

    it('returns every current stay with sede, unit, state and account, units first', async () => {
      mockLists(estadias);

      await expect(service.listar()).resolves.toEqual([
        {
          _id: 'i2',
          nombre: 'Bruno',
          apellido: 'Sosa',
          dni: '2',
          email: 'bruno@x.com',
          email2: 'b2@x.com',
          fechaEntrada: estadias[1].fechaEntrada,
          sede: { _id: SEDE, nombre: 'Hostal Mayelewoo' },
          unidad: { _id: UNIDAD, tipo: 'habitacion', identificador: '4' },
          estado: 'confirmado',
          tieneCuenta: false,
          fechaVencimientoContrato: null,
          contrato: null,
        },
        {
          _id: 'i1',
          nombre: 'Ana',
          apellido: 'Paz',
          dni: '1',
          email: 'ana@x.com',
          email2: null,
          fechaEntrada: estadias[0].fechaEntrada,
          sede: { _id: SEDE, nombre: 'Hostal Mayelewoo' },
          unidad: null,
          estado: 'pendiente',
          tieneCuenta: true,
          fechaVencimientoContrato: null,
          contrato: null,
        },
      ]);
      expect(inquilinoModel.find).toHaveBeenCalledWith({ fechaSalida: null });
    });

    it('filters pending and confirmed stays', async () => {
      mockLists([]);
      await service.listar('pendiente');
      expect(inquilinoModel.find).toHaveBeenLastCalledWith({
        fechaSalida: null,
        unidad: null,
      });
      await service.listar('confirmado');
      expect(inquilinoModel.find).toHaveBeenLastCalledWith({
        fechaSalida: null,
        unidad: { $ne: null },
      });
    });

    it('shows a missing sede as null', async () => {
      mockLists([{ ...estadias[0], sede: undefined }]);
      const [item] = await service.listar();
      expect(item.sede).toBeNull();
    });

    it('orders rooms 1 to 8, then apartments 1 to 4, then stays without a unit', async () => {
      const unidades = [
        { tipo: 'apartamento', identificador: '3' },
        { tipo: 'habitacion', identificador: '10' },
        { tipo: 'habitacion', identificador: '6' },
        { tipo: 'apartamento', identificador: '1' },
        { tipo: 'habitacion', identificador: '1' },
        { tipo: 'habitacion', identificador: '2' },
      ].map((u) => ({ _id: new Types.ObjectId(), ...u }));
      const lista = [
        { ...estadias[0], _id: 'sin-unidad', unidad: null },
        ...unidades.map((u, i) => ({
          ...estadias[1],
          _id: `e${i}`,
          unidad: u._id,
        })),
      ];
      mockLists(lista);
      unidadModel.find.mockReturnValue(query(unidades));

      const items = await service.listar();

      expect(
        items.map((i) =>
          i.unidad ? `${i.unidad.tipo} ${i.unidad.identificador}` : 'sin',
        ),
      ).toEqual([
        'habitacion 1',
        'habitacion 2',
        'habitacion 6',
        'habitacion 10',
        'apartamento 1',
        'apartamento 3',
        'sin',
      ]);
    });
  });

  describe('actualizar (sede and unit)', () => {
    const pendiente = () =>
      doc({
        _id: 'i1',
        dni: '1',
        dniNormalizado: '1',
        email: 'a@x.com',
        sede: SEDE,
        unidad: null as Types.ObjectId | null,
        fechaSalida: null,
      });

    it('answers 409 La sede está inactiva when assigning a unit in an inactive sede (S7)', async () => {
      const inquilino = pendiente();
      inquilinoModel.findById.mockResolvedValue(inquilino);
      sedeModel.findById.mockResolvedValue({ _id: SEDE, activa: false });
      unidadActiva();
      await expect(
        service.actualizar('i1', { unidadId: UNIDAD.toString() }),
      ).rejects.toThrow(new ConflictException('La sede está inactiva'));
      expect(inquilino.save).not.toHaveBeenCalled();
    });

    it('assigns a unit of its sede to a pending tenant', async () => {
      const inquilino = pendiente();
      inquilinoModel.findById.mockResolvedValue(inquilino);
      sedeActiva();
      unidadActiva();

      await service.actualizar('i1', { unidadId: UNIDAD.toString() });

      expect(String(inquilino.unidad)).toBe(UNIDAD.toString());
      expect(inquilino.save).toHaveBeenCalled();
    });

    it('changes the sede of a pending tenant', async () => {
      const inquilino = pendiente();
      inquilinoModel.findById.mockResolvedValue(inquilino);
      sedeModel.findById.mockResolvedValue({ _id: OTRA_SEDE, activa: true });

      await service.actualizar('i1', { sedeId: OTRA_SEDE.toString() });

      expect(String(inquilino.sede)).toBe(OTRA_SEDE.toString());
    });

    it('answers 400 when the unit is not of its sede', async () => {
      inquilinoModel.findById.mockResolvedValue(pendiente());
      sedeActiva();
      unidadActiva(OTRA_SEDE);
      await expect(
        service.actualizar('i1', { unidadId: UNIDAD.toString() }),
      ).rejects.toThrow(
        new BadRequestException('La unidad no pertenece a la sede'),
      );
    });

    describe('a confirmed tenant (SPEC 25)', () => {
      const confirmado = () => {
        const inquilino = pendiente();
        inquilino.unidad = UNIDAD;
        return inquilino;
      };
      const OTRA_UNIDAD = new Types.ObjectId();

      it('moves to another free unit of its sede', async () => {
        const inquilino = confirmado();
        inquilinoModel.findById.mockResolvedValue(inquilino);
        sedeActiva();
        unidadActiva();

        await service.actualizar('i1', {
          sedeId: SEDE.toString(),
          unidadId: OTRA_UNIDAD.toString(),
        });

        expect(String(inquilino.unidad)).toBe(OTRA_UNIDAD.toString());
        expect(String(inquilino.sede)).toBe(SEDE.toString());
        expect(unidadModel.findById).toHaveBeenCalledWith(
          OTRA_UNIDAD.toString(),
        );
        expect(inquilino.save).toHaveBeenCalled();
      });

      it('moves to a unit of another sede', async () => {
        const inquilino = confirmado();
        inquilinoModel.findById.mockResolvedValue(inquilino);
        sedeModel.findById.mockResolvedValue({ _id: OTRA_SEDE, activa: true });
        unidadActiva(OTRA_SEDE);

        await service.actualizar('i1', {
          sedeId: OTRA_SEDE.toString(),
          unidadId: OTRA_UNIDAD.toString(),
        });

        expect(String(inquilino.sede)).toBe(OTRA_SEDE.toString());
        expect(String(inquilino.unidad)).toBe(OTRA_UNIDAD.toString());
        expect(sedeModel.findById).toHaveBeenCalledWith(OTRA_SEDE.toString());
      });

      it('answers 400 when only the sede changes', async () => {
        const inquilino = confirmado();
        inquilinoModel.findById.mockResolvedValue(inquilino);
        sedeModel.findById.mockResolvedValue({ _id: OTRA_SEDE, activa: true });
        unidadActiva();

        await expect(
          service.actualizar('i1', { sedeId: OTRA_SEDE.toString() }),
        ).rejects.toThrow(
          new BadRequestException('La unidad no pertenece a la sede'),
        );
        expect(inquilino.save).not.toHaveBeenCalled();
      });

      it('answers 409 when the new unit is inactive', async () => {
        const inquilino = confirmado();
        inquilinoModel.findById.mockResolvedValue(inquilino);
        sedeActiva();
        unidadModel.findById.mockResolvedValue({
          _id: OTRA_UNIDAD,
          sede: SEDE,
          activa: false,
        });

        await expect(
          service.actualizar('i1', { unidadId: OTRA_UNIDAD.toString() }),
        ).rejects.toThrow(new ConflictException('La unidad está inactiva'));
        expect(inquilino.save).not.toHaveBeenCalled();
      });

      it('answers 409 La sede está inactiva when the sede is inactive', async () => {
        const inquilino = confirmado();
        inquilinoModel.findById.mockResolvedValue(inquilino);
        sedeModel.findById.mockResolvedValue({ _id: SEDE, activa: false });
        unidadActiva();

        await expect(
          service.actualizar('i1', { unidadId: OTRA_UNIDAD.toString() }),
        ).rejects.toThrow(new ConflictException('La sede está inactiva'));
        expect(inquilino.save).not.toHaveBeenCalled();
      });

      it('answers 409 when the new unit is already taken', async () => {
        const inquilino = confirmado();
        inquilino.save.mockRejectedValue(duplicateKeyOn('unidad'));
        inquilinoModel.findById.mockResolvedValue(inquilino);
        sedeActiva();
        unidadActiva();

        await expect(
          service.actualizar('i1', { unidadId: OTRA_UNIDAD.toString() }),
        ).rejects.toThrow(
          new ConflictException('La unidad ya tiene un inquilino'),
        );
      });

      it('checks nothing when the sede and the unit are the current ones', async () => {
        const inquilino = confirmado();
        inquilinoModel.findById.mockResolvedValue(inquilino);

        await service.actualizar('i1', {
          sedeId: SEDE.toString(),
          unidadId: UNIDAD.toString(),
          nombre: 'Otro',
        });

        expect(sedeModel.findById).not.toHaveBeenCalled();
        expect(unidadModel.findById).not.toHaveBeenCalled();
        expect(String(inquilino.unidad)).toBe(UNIDAD.toString());
        expect((inquilino as { nombre?: string }).nombre).toBe('Otro');
        expect(inquilino.save).toHaveBeenCalled();
      });
    });

    it('answers 409 when the unit is already taken', async () => {
      const inquilino = pendiente();
      inquilino.save.mockRejectedValue(duplicateKeyOn('unidad'));
      inquilinoModel.findById.mockResolvedValue(inquilino);
      sedeActiva();
      unidadActiva();
      await expect(
        service.actualizar('i1', { unidadId: UNIDAD.toString() }),
      ).rejects.toThrow(
        new ConflictException('La unidad ya tiene un inquilino'),
      );
    });
  });

  describe('actualizar (linked account by DNI and email)', () => {
    const vigente = () =>
      doc({
        _id: 'i1',
        dni: '1',
        dniNormalizado: '1',
        email: 'a@x.com',
        sede: SEDE,
        unidad: UNIDAD,
        fechaSalida: null,
      });
    const cuenta = { _id: 'u1' };

    it('looks the linked account up by the previous DNI and email', async () => {
      inquilinoModel.findById.mockResolvedValue(vigente());
      userModel.findOne.mockResolvedValue(cuenta);
      userModel.exists.mockResolvedValue(null);

      await service.actualizar('i1', { dni: '2.000' });

      expect(userModel.findOne).toHaveBeenCalledWith({
        dniNormalizado: '1',
        email: 'a@x.com',
        role: 'inquilino',
      });
      expect(userModel.updateOne).toHaveBeenCalledWith(
        { _id: 'u1' },
        { $set: { dniNormalizado: '2000', email: 'a@x.com' } },
      );
    });

    it('moves the linked account to the new email too', async () => {
      inquilinoModel.findById.mockResolvedValue(vigente());
      userModel.findOne.mockResolvedValue(cuenta);
      userModel.exists.mockResolvedValue(null);

      await service.actualizar('i1', { email: 'Nueva@X.com' });

      expect(userModel.exists).toHaveBeenCalledWith({
        email: 'nueva@x.com',
        _id: { $ne: 'u1' },
      });
      expect(userModel.updateOne).toHaveBeenCalledWith(
        { _id: 'u1' },
        { $set: { dniNormalizado: '1', email: 'nueva@x.com' } },
      );
    });

    it('answers 409 Ya hay una cuenta con ese correo before saving', async () => {
      const inquilino = vigente();
      inquilinoModel.findById.mockResolvedValue(inquilino);
      userModel.findOne.mockResolvedValue(cuenta);
      userModel.exists.mockResolvedValue({ _id: 'u2' });

      await expect(
        service.actualizar('i1', { email: 'otra@x.com' }),
      ).rejects.toThrow(
        new ConflictException('Ya hay una cuenta con ese correo'),
      );
      expect(inquilino.save).not.toHaveBeenCalled();
    });

    it('answers 409 Ya hay una cuenta con ese DNI before saving', async () => {
      const inquilino = vigente();
      inquilinoModel.findById.mockResolvedValue(inquilino);
      userModel.findOne.mockResolvedValue(null);
      userModel.exists.mockResolvedValue({ _id: 'u2' });

      await expect(service.actualizar('i1', { dni: '2' })).rejects.toThrow(
        new ConflictException('Ya hay una cuenta con ese DNI'),
      );
      expect(inquilino.save).not.toHaveBeenCalled();
      expect(userModel.updateOne).not.toHaveBeenCalled();
    });

    it('changes no account when none is linked', async () => {
      inquilinoModel.findById.mockResolvedValue(vigente());
      userModel.findOne.mockResolvedValue(null);
      userModel.exists.mockResolvedValue(null);

      await service.actualizar('i1', { dni: '2', email: 'b@x.com' });

      expect(userModel.updateOne).not.toHaveBeenCalled();
    });

    it('does not touch accounts when DNI and email stay the same', async () => {
      inquilinoModel.findById.mockResolvedValue(vigente());
      await service.actualizar('i1', {
        dni: ' 1 ',
        email: 'A@x.com',
        fechaEntrada: '2026-02-01',
      });
      expect(userModel.findOne).not.toHaveBeenCalled();
      expect(userModel.updateOne).not.toHaveBeenCalled();
    });
  });

  describe('liberar (discard frees the account)', () => {
    const estadia = (unidad: Types.ObjectId | null) =>
      doc({
        _id: 'i1',
        dniNormalizado: '1',
        email: 'a@x.com',
        unidad,
        fechaEntrada: new Date('2026-12-01T00:00:00.000Z'),
        fechaSalida: null as Date | null,
      });

    it('deactivates the linked account and unsets its DNI when discarding a pending tenant', async () => {
      const inquilino = estadia(null);
      inquilinoModel.findById.mockResolvedValue(inquilino);

      await service.liberar('i1', {});

      expect(inquilino.fechaSalida).toEqual(
        new Date('2026-12-22T00:00:00.000Z'),
      );
      expect(userModel.updateOne).toHaveBeenCalledWith(
        { dniNormalizado: '1', email: 'a@x.com', role: 'inquilino' },
        { $set: { isActive: false }, $unset: { dniNormalizado: 1 } },
      );
    });

    it('keeps the account of a confirmed tenant that leaves', async () => {
      inquilinoModel.findById.mockResolvedValue(estadia(UNIDAD));
      await service.liberar('i1', {});
      expect(userModel.updateOne).not.toHaveBeenCalled();
    });
  });

  describe('borrar (SPEC 06)', () => {
    const ID = new Types.ObjectId();
    const estadia = (fields: object = {}) =>
      doc({
        _id: ID,
        dniNormalizado: '12345678',
        email: 'a@x.com',
        unidad: UNIDAD as Types.ObjectId | null,
        fechaEntrada: new Date('2026-12-01T00:00:00.000Z'),
        fechaSalida: null as Date | null,
        ...fields,
      });
    const borrados = (account: number, closed: number, current = 1) => {
      userModel.deleteOne.mockResolvedValue({ deletedCount: account });
      inquilinoModel.deleteMany.mockResolvedValue({ deletedCount: closed });
      inquilinoModel.deleteOne.mockResolvedValue({ deletedCount: current });
    };
    // SPEC 17 looks for contract PDFs to delete first; none in these SPEC 06 cases.
    beforeEach(() => {
      inquilinoModel.find.mockReturnValue(query([]));
    });

    it('deletes the tenant account by DNI, then every closed stay of that DNI, then the current stay', async () => {
      inquilinoModel.findById.mockResolvedValue(estadia({ unidad: null }));
      borrados(1, 2);

      const result = await service.borrar(ID.toString());

      expect(result).toEqual({ estadiasBorradas: 3, cuentaBorrada: true });
      expect(userModel.deleteOne).toHaveBeenCalledWith({
        role: 'inquilino',
        dniNormalizado: '12345678',
      });
      // Closed stays go by DNI only, whatever their email.
      expect(inquilinoModel.deleteMany).toHaveBeenCalledWith({
        dniNormalizado: '12345678',
        _id: { $ne: ID },
      });
      expect(inquilinoModel.deleteOne).toHaveBeenCalledWith({ _id: ID });
      const order = [
        userModel.deleteOne,
        inquilinoModel.deleteMany,
        inquilinoModel.deleteOne,
      ].map((fn) => fn.mock.invocationCallOrder[0]);
      expect(order).toEqual([...order].sort((a, b) => a - b));
    });

    it('deletes a confirmed tenant without an account (its unit becomes free)', async () => {
      inquilinoModel.findById.mockResolvedValue(estadia());
      borrados(0, 0);

      const result = await service.borrar(ID.toString());

      expect(result).toEqual({ estadiasBorradas: 1, cuentaBorrada: false });
      expect(inquilinoModel.deleteOne).toHaveBeenCalledWith({ _id: ID });
    });

    it('never targets an admin account', async () => {
      inquilinoModel.findById.mockResolvedValue(estadia());
      borrados(0, 0);

      await service.borrar(ID.toString());

      for (const [filter] of userModel.deleteOne.mock.calls as [
        Record<string, unknown>,
      ][]) {
        expect(filter.role).toBe('inquilino');
      }
    });

    it.each([[''], [undefined], [null]])(
      'only deletes the current stay when its normalized DNI is %p',
      async (dniNormalizado) => {
        inquilinoModel.findById.mockResolvedValue(estadia({ dniNormalizado }));
        borrados(0, 0);

        const result = await service.borrar(ID.toString());

        expect(result).toEqual({ estadiasBorradas: 1, cuentaBorrada: false });
        expect(userModel.deleteOne).not.toHaveBeenCalled();
        expect(inquilinoModel.deleteMany).not.toHaveBeenCalled();
        expect(inquilinoModel.deleteOne).toHaveBeenCalledWith({ _id: ID });
      },
    );

    it('answers 404 for an unknown stay and 409 for a closed one, deleting nothing', async () => {
      inquilinoModel.findById.mockResolvedValueOnce(null);
      await expect(service.borrar(ID.toString())).rejects.toThrow(
        new NotFoundException('Inquilino no encontrado'),
      );

      inquilinoModel.findById.mockResolvedValueOnce(
        estadia({ fechaSalida: new Date('2026-12-10T00:00:00.000Z') }),
      );
      await expect(service.borrar(ID.toString())).rejects.toThrow(
        new ConflictException('La estadía ya terminó'),
      );

      expect(userModel.deleteOne).not.toHaveBeenCalled();
      expect(inquilinoModel.deleteMany).not.toHaveBeenCalled();
      expect(inquilinoModel.deleteOne).not.toHaveBeenCalled();
    });
  });

  describe('resetearPassword', () => {
    it('stores a hash of a new 10-character password and returns it once', async () => {
      inquilinoModel.findById.mockResolvedValue({
        dniNormalizado: '1',
        email: 'a@x.com',
      });
      const user = doc({ password: 'old-hash' as string | undefined });
      userModel.findOne.mockResolvedValue(user);

      const { passwordTemporal } = await service.resetearPassword('i1');

      expect(passwordTemporal).toMatch(/^[A-Za-z0-9]{10}$/);
      expect(userModel.findOne).toHaveBeenCalledWith({
        dniNormalizado: '1',
        email: 'a@x.com',
        role: 'inquilino',
      });
      expect(user.password).not.toBe('old-hash');
      await expect(
        bcrypt.compare(passwordTemporal, user.password as string),
      ).resolves.toBe(true);
      expect(user.save).toHaveBeenCalled();
    });

    it('answers 404 El inquilino no tiene cuenta', async () => {
      inquilinoModel.findById.mockResolvedValue({ dniNormalizado: '1' });
      userModel.findOne.mockResolvedValue(null);
      await expect(service.resetearPassword('i1')).rejects.toThrow(
        new NotFoundException('El inquilino no tiene cuenta'),
      );
    });

    it('answers 404 Inquilino no encontrado', async () => {
      inquilinoModel.findById.mockResolvedValue(null);
      await expect(service.resetearPassword('i1')).rejects.toThrow(
        new NotFoundException('Inquilino no encontrado'),
      );
    });
  });

  describe('perfilPorDni', () => {
    it('describes a pending stay', async () => {
      inquilinoModel.findOne.mockReturnValue(
        query({
          nombre: 'Ana',
          apellido: 'Paz',
          dni: '1.000',
          sede: SEDE,
          unidad: null,
          fechaEntrada: new Date('2026-12-22T00:00:00.000Z'),
          fechaSalida: null,
        }),
      );
      sedeModel.findById.mockReturnValue(
        query({ _id: SEDE, nombre: 'Hostal Mayelewoo' }),
      );

      await expect(service.perfilPorDni('1000', 'ana@x.com')).resolves.toEqual({
        nombre: 'Ana',
        apellido: 'Paz',
        dni: '1.000',
        email: 'ana@x.com',
        estado: 'pendiente',
        sede: { _id: SEDE, nombre: 'Hostal Mayelewoo' },
        unidad: null,
        fechaEntrada: '2026-12-22',
        fechaVencimientoContrato: null,
        contrato: null,
      });
      expect(inquilinoModel.findOne).toHaveBeenCalledWith({
        dniNormalizado: '1000',
        email: 'ana@x.com',
        fechaSalida: null,
      });
    });

    it('describes a confirmed stay with its unit', async () => {
      inquilinoModel.findOne.mockReturnValue(
        query({
          nombre: 'Ana',
          apellido: 'Paz',
          dni: '1',
          sede: SEDE,
          unidad: UNIDAD,
          fechaEntrada: new Date('2026-01-02T00:00:00.000Z'),
        }),
      );
      sedeModel.findById.mockReturnValue(query({ _id: SEDE, nombre: 'H' }));
      unidadModel.findById.mockReturnValue(
        query({ _id: UNIDAD, tipo: 'apartamento', identificador: '2A' }),
      );

      const perfil = await service.perfilPorDni('1', 'a@x.com');
      expect(perfil.estado).toBe('confirmado');
      expect(perfil.unidad).toEqual({
        _id: UNIDAD,
        tipo: 'apartamento',
        identificador: '2A',
      });
      expect(perfil.fechaEntrada).toBe('2026-01-02');
    });

    it('answers sin_estadia with the names of the last stay', async () => {
      inquilinoModel.findOne
        .mockReturnValueOnce(query(null))
        .mockReturnValueOnce(
          query({ nombre: 'Ana', apellido: 'Paz', dni: '1' }),
        );

      await expect(service.perfilPorDni('1', 'a@x.com')).resolves.toEqual({
        nombre: 'Ana',
        apellido: 'Paz',
        dni: '1',
        email: 'a@x.com',
        estado: 'sin_estadia',
        sede: null,
        unidad: null,
        fechaEntrada: null,
        fechaVencimientoContrato: null,
        contrato: null,
      });
    });
  });
});
