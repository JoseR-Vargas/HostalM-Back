import { ConflictException, NotFoundException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { Sede } from './schemas/sede.schema';
import { Unidad } from './schemas/unidad.schema';
import { InquilinosService } from '../inquilinos/inquilinos.service';
import { SedesService } from './sedes.service';

const duplicateKeyError = () =>
  Object.assign(new Error('E11000 duplicate key error'), { code: 11000 });

/** A loaded mongoose document: plain fields plus a `save` that resolves to itself. */
function doc<T extends object>(fields: T) {
  const document = { ...fields, save: jest.fn() };
  document.save.mockResolvedValue(document);
  return document;
}

describe('SedesService', () => {
  let service: SedesService;
  const sedeModel = {
    find: jest.fn(),
    findById: jest.fn(),
    findOne: jest.fn(),
    create: jest.fn(),
  };
  const unidadModel = {
    find: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    collection: { updateMany: jest.fn() },
  };
  const config = { get: jest.fn() };
  const inquilinos = {
    vigentes: jest.fn(),
    unidadOcupada: jest.fn(),
    sedeOcupada: jest.fn(),
  };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        SedesService,
        { provide: getModelToken(Sede.name), useValue: sedeModel },
        { provide: getModelToken(Unidad.name), useValue: unidadModel },
        { provide: ConfigService, useValue: config },
        { provide: InquilinosService, useValue: inquilinos },
      ],
    }).compile();
    service = moduleRef.get(SedesService);
    inquilinos.vigentes.mockResolvedValue([]);
    inquilinos.unidadOcupada.mockResolvedValue(false);
    inquilinos.sedeOcupada.mockResolvedValue(false);
  });

  describe('opciones', () => {
    it('returns only _id and nombre of active sedes, the principal first', async () => {
      const a = new Types.ObjectId();
      const b = new Types.ObjectId();
      const lean = jest.fn().mockResolvedValue([
        {
          _id: a,
          nombre: 'Zeta',
          principal: false,
          direccion: 'x',
          activa: true,
        },
        {
          _id: b,
          nombre: 'Hostal Mayelewoo',
          principal: true,
          direccion: 'y',
          activa: true,
        },
      ]);
      sedeModel.find.mockReturnValue({ lean });

      await expect(service.opciones()).resolves.toEqual([
        { _id: b, nombre: 'Hostal Mayelewoo' },
        { _id: a, nombre: 'Zeta' },
      ]);
      expect(sedeModel.find).toHaveBeenCalledWith({ activa: true });
    });
  });

  describe('listar', () => {
    it('adds the current tenant to each unit, or null when it is free', async () => {
      const sedeId = new Types.ObjectId();
      const ocupada = new Types.ObjectId();
      const libre = new Types.ObjectId();
      sedeModel.find.mockReturnValue({
        lean: jest
          .fn()
          .mockResolvedValue([
            { _id: sedeId, nombre: 'Hostal Mayelewoo', principal: true },
          ]),
      });
      unidadModel.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          {
            _id: ocupada,
            sede: sedeId,
            tipo: 'habitacion',
            identificador: '3',
          },
          { _id: libre, sede: sedeId, tipo: 'habitacion', identificador: '4' },
        ]),
      });
      const fechaEntrada = new Date('2025-03-01T00:00:00.000Z');
      inquilinos.vigentes.mockResolvedValue([
        {
          _id: 'i1',
          unidad: ocupada,
          nombre: 'Jennifer',
          apellido: 'Martínez',
          dni: '12.345.678',
          dniNormalizado: '12345678',
          email: 'jennifer@example.com',
          email2: undefined,
          fechaEntrada,
          fechaSalida: null,
        },
      ]);

      const [sede] = await service.listar();

      expect(sede.unidades[0].inquilino).toEqual({
        _id: 'i1',
        nombre: 'Jennifer',
        apellido: 'Martínez',
        dni: '12.345.678',
        email: 'jennifer@example.com',
        email2: null,
        fechaEntrada,
      });
      expect(sede.unidades[1].inquilino).toBeNull();
    });

    it('puts the principal sede first, the rest by name, each with its sorted units', async () => {
      const principal = new Types.ObjectId();
      const otra = new Types.ObjectId();
      const zeta = new Types.ObjectId();
      sedeModel.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { _id: zeta, nombre: 'Zeta Rooms', principal: false, activa: false },
          { _id: principal, nombre: 'Hostal Mayelewoo', principal: true },
          { _id: otra, nombre: 'Apart Centro', principal: false },
        ]),
      });
      unidadModel.find.mockReturnValue({
        lean: jest.fn().mockResolvedValue([
          { sede: principal, tipo: 'apartamento', identificador: '2B' },
          { sede: principal, tipo: 'habitacion', identificador: '10' },
          { sede: principal, tipo: 'apartamento', identificador: '2A' },
          {
            sede: principal,
            tipo: 'habitacion',
            identificador: '3',
            activa: false,
          },
          { sede: otra, tipo: 'habitacion', identificador: '1' },
        ]),
      });

      const sedes = await service.listar();

      expect(sedes.map((s) => s.nombre)).toEqual([
        'Hostal Mayelewoo',
        'Apart Centro',
        'Zeta Rooms',
      ]);
      expect(
        sedes[0].unidades.map((u) => `${u.tipo} ${u.identificador}`),
      ).toEqual([
        'habitacion 3',
        'habitacion 10',
        'apartamento 2A',
        'apartamento 2B',
      ]);
      expect(sedes[1].unidades).toHaveLength(1);
      expect(sedes[2].unidades).toEqual([]);
    });
  });

  describe('crearSede', () => {
    it('stores the trimmed name, its normalized form and the address', async () => {
      sedeModel.create.mockImplementation((data: object) =>
        Promise.resolve({ _id: 'id', ...data }),
      );

      const sede = await service.crearSede({
        nombre: '  Apart Centro ',
        direccion: ' Calle 1 ',
      });

      expect(sedeModel.create).toHaveBeenCalledWith({
        nombre: 'Apart Centro',
        nombreNormalizado: 'apart centro',
        direccion: 'Calle 1',
      });
      expect(sede).toMatchObject({ nombre: 'Apart Centro' });
    });

    it('answers 409 when the name already exists, regardless of case', async () => {
      sedeModel.create.mockRejectedValue(duplicateKeyError());

      await expect(
        service.crearSede({ nombre: 'hostal mayelewoo', direccion: 'x' }),
      ).rejects.toThrow(
        new ConflictException('Ya existe una sede con ese nombre'),
      );
    });

    it('does not hide other errors', async () => {
      sedeModel.create.mockRejectedValue(new Error('db down'));

      await expect(
        service.crearSede({ nombre: 'A', direccion: 'x' }),
      ).rejects.toThrow('db down');
    });
  });

  describe('actualizarSede', () => {
    it('answers 409 when deactivating a sede with occupied units', async () => {
      const sede = doc({ _id: 's1', nombre: 'A', activa: true });
      sedeModel.findById.mockResolvedValue(sede);
      inquilinos.sedeOcupada.mockResolvedValue(true);

      await expect(
        service.actualizarSede('s1', { activa: false }),
      ).rejects.toThrow(
        new ConflictException(
          'La sede tiene unidades ocupadas; liberalas antes de desactivarla',
        ),
      );
      expect(inquilinos.sedeOcupada).toHaveBeenCalledWith('s1');
      expect(sede.save).not.toHaveBeenCalled();
    });

    it('does not check occupancy for other edits', async () => {
      const sede = doc({ nombre: 'A', activa: true });
      sedeModel.findById.mockResolvedValue(sede);
      inquilinos.sedeOcupada.mockResolvedValue(true);

      await service.actualizarSede('s1', { nombre: 'B', activa: true });

      expect(inquilinos.sedeOcupada).not.toHaveBeenCalled();
      expect(sede.save).toHaveBeenCalled();
    });

    it('answers 404 when the sede does not exist', async () => {
      sedeModel.findById.mockResolvedValue(null);

      await expect(
        service.actualizarSede('id', { nombre: 'X' }),
      ).rejects.toThrow(new NotFoundException('Sede no encontrada'));
    });

    it('updates name, normalized name, address and state', async () => {
      const sede = doc({
        nombre: 'Viejo',
        nombreNormalizado: 'viejo',
        direccion: 'A',
        activa: true,
      });
      sedeModel.findById.mockResolvedValue(sede);

      const updated = await service.actualizarSede('id', {
        nombre: ' Nuevo ',
        direccion: ' B ',
        activa: false,
      });

      expect(updated).toMatchObject({
        nombre: 'Nuevo',
        nombreNormalizado: 'nuevo',
        direccion: 'B',
        activa: false,
      });
      expect(sede.save).toHaveBeenCalled();
    });

    it('reactivates without touching other fields', async () => {
      const sede = doc({ nombre: 'A', direccion: 'B', activa: false });
      sedeModel.findById.mockResolvedValue(sede);

      const updated = await service.actualizarSede('id', { activa: true });

      expect(updated).toMatchObject({
        nombre: 'A',
        direccion: 'B',
        activa: true,
      });
    });

    it('answers 409 when the new name is taken', async () => {
      const sede = doc({ nombre: 'A' });
      sede.save.mockRejectedValue(duplicateKeyError());
      sedeModel.findById.mockResolvedValue(sede);

      await expect(
        service.actualizarSede('id', { nombre: 'Hostal Mayelewoo' }),
      ).rejects.toThrow(
        new ConflictException('Ya existe una sede con ese nombre'),
      );
    });
  });

  describe('crearUnidad', () => {
    const sedeId = new Types.ObjectId().toString();

    it('answers 404 when the sede does not exist', async () => {
      sedeModel.findById.mockResolvedValue(null);

      await expect(
        service.crearUnidad(sedeId, { tipo: 'habitacion', identificador: '3' }),
      ).rejects.toThrow(new NotFoundException('Sede no encontrada'));
      expect(unidadModel.create).not.toHaveBeenCalled();
    });

    it('answers 409 when the sede is inactive', async () => {
      sedeModel.findById.mockResolvedValue({ _id: sedeId, activa: false });

      await expect(
        service.crearUnidad(sedeId, { tipo: 'habitacion', identificador: '3' }),
      ).rejects.toThrow(new ConflictException('La sede está inactiva'));
      expect(unidadModel.create).not.toHaveBeenCalled();
    });

    it('creates the unit with its normalized identifier', async () => {
      sedeModel.findById.mockResolvedValue({ _id: sedeId, activa: true });
      unidadModel.create.mockImplementation((data: object) =>
        Promise.resolve({ _id: 'u1', ...data }),
      );

      const unidad = await service.crearUnidad(sedeId, {
        tipo: 'apartamento',
        identificador: ' 2a ',
      });

      expect(unidadModel.create).toHaveBeenCalledWith({
        sede: sedeId,
        tipo: 'apartamento',
        identificador: '2a',
        identificadorNormalizado: '2A',
      });
      expect(unidad).toMatchObject({ identificador: '2a' });
    });

    it('answers 409 naming the unit when it already exists in the sede', async () => {
      sedeModel.findById.mockResolvedValue({ _id: sedeId, activa: true });
      unidadModel.create.mockRejectedValue(duplicateKeyError());

      await expect(
        service.crearUnidad(sedeId, {
          tipo: 'apartamento',
          identificador: '2a',
        }),
      ).rejects.toThrow(
        new ConflictException('Ya existe Apartamento 2A en esta sede'),
      );
    });
  });

  describe('actualizarUnidad', () => {
    it('answers 409 when deactivating an occupied unit', async () => {
      const unidad = doc({
        tipo: 'habitacion',
        identificador: '3',
        activa: true,
      });
      unidadModel.findById.mockResolvedValue(unidad);
      inquilinos.unidadOcupada.mockResolvedValue(true);

      await expect(
        service.actualizarUnidad('u1', { activa: false }),
      ).rejects.toThrow(
        new ConflictException(
          'La unidad tiene un inquilino; liberala antes de desactivarla',
        ),
      );
      expect(inquilinos.unidadOcupada).toHaveBeenCalledWith('u1');
      expect(unidad.save).not.toHaveBeenCalled();
    });

    it('does not check occupancy when renaming or reactivating', async () => {
      const unidad = doc({
        tipo: 'habitacion',
        identificador: '3',
        activa: false,
      });
      unidadModel.findById.mockResolvedValue(unidad);
      inquilinos.unidadOcupada.mockResolvedValue(true);

      await service.actualizarUnidad('u1', {
        identificador: '4',
        activa: true,
      });

      expect(inquilinos.unidadOcupada).not.toHaveBeenCalled();
      expect(unidad.save).toHaveBeenCalled();
    });

    it('answers 404 when the unit does not exist', async () => {
      unidadModel.findById.mockResolvedValue(null);

      await expect(
        service.actualizarUnidad('id', { activa: false }),
      ).rejects.toThrow(new NotFoundException('Unidad no encontrada'));
    });

    it('updates type and identifier together with the normalized identifier', async () => {
      const unidad = doc({
        tipo: 'habitacion',
        identificador: '3',
        identificadorNormalizado: '3',
        activa: true,
      });
      unidadModel.findById.mockResolvedValue(unidad);

      const updated = await service.actualizarUnidad('id', {
        tipo: 'apartamento',
        identificador: ' 2b ',
      });

      expect(updated).toMatchObject({
        tipo: 'apartamento',
        identificador: '2b',
        identificadorNormalizado: '2B',
        activa: true,
      });
      expect(unidad.save).toHaveBeenCalled();
    });

    it('deactivates and reactivates without deleting', async () => {
      const unidad = doc({
        tipo: 'habitacion',
        identificador: '3',
        activa: true,
      });
      unidadModel.findById.mockResolvedValue(unidad);

      await service.actualizarUnidad('id', { activa: false });
      expect(unidad.activa).toBe(false);
      await service.actualizarUnidad('id', { activa: true });
      expect(unidad.activa).toBe(true);
    });

    it('answers 409 when the edit collides with another unit of the sede', async () => {
      const unidad = doc({ tipo: 'habitacion', identificador: '3' });
      unidad.save.mockRejectedValue(duplicateKeyError());
      unidadModel.findById.mockResolvedValue(unidad);

      await expect(
        service.actualizarUnidad('id', { identificador: '4' }),
      ).rejects.toThrow(
        new ConflictException('Ya existe Habitación 4 en esta sede'),
      );
    });
  });

  describe('migrarSedeDeUnidades', () => {
    // A malformed text value would make $toObjectId throw and stop the server from starting.
    it('converts the sede of units stored as text into an ObjectId, once', async () => {
      unidadModel.collection.updateMany.mockResolvedValue({ modifiedCount: 2 });

      await expect(service.migrarSedeDeUnidades()).resolves.toBe(2);

      expect(unidadModel.collection.updateMany).toHaveBeenCalledWith(
        { sede: { $type: 'string', $regex: /^[0-9a-fA-F]{24}$/ } },
        [{ $set: { sede: { $toObjectId: '$sede' } } }],
      );
    });

    it('does nothing when every unit is already migrated', async () => {
      unidadModel.collection.updateMany.mockResolvedValue({ modifiedCount: 0 });

      await expect(service.migrarSedeDeUnidades()).resolves.toBe(0);
    });
  });

  describe('asegurarSedePrincipal', () => {
    it('creates Hostal Mayelewoo with the configured address when there is no principal sede', async () => {
      sedeModel.findOne.mockResolvedValue(null);
      config.get.mockReturnValue(' Calle Ejemplo 123 ');

      await service.asegurarSedePrincipal();

      expect(sedeModel.findOne).toHaveBeenCalledWith({ principal: true });
      expect(config.get).toHaveBeenCalledWith('SEDE_PRINCIPAL_DIRECCION');
      expect(sedeModel.create).toHaveBeenCalledWith({
        nombre: 'Hostal Mayelewoo',
        nombreNormalizado: 'hostal mayelewoo',
        direccion: 'Calle Ejemplo 123',
        principal: true,
        activa: true,
      });
    });

    it.each([undefined, '', '   '])(
      'uses "Dirección pendiente" when SEDE_PRINCIPAL_DIRECCION is %p',
      async (value) => {
        sedeModel.findOne.mockResolvedValue(null);
        config.get.mockReturnValue(value);

        await service.asegurarSedePrincipal();

        expect(sedeModel.create).toHaveBeenCalledWith(
          expect.objectContaining({ direccion: 'Dirección pendiente' }),
        );
      },
    );

    it('does not fail the boot when another instance created the principal sede first', async () => {
      sedeModel.findOne.mockResolvedValue(null);
      sedeModel.create.mockRejectedValue(duplicateKeyError());

      await expect(service.asegurarSedePrincipal()).resolves.toBeUndefined();
    });

    it('still fails on errors other than a duplicate key', async () => {
      sedeModel.findOne.mockResolvedValue(null);
      sedeModel.create.mockRejectedValue(new Error('db down'));

      await expect(service.asegurarSedePrincipal()).rejects.toThrow('db down');
    });

    it('does not create another one when a principal sede exists, even if renamed', async () => {
      sedeModel.findOne.mockResolvedValue({
        nombre: 'Mayelewoo Centro',
        principal: true,
      });

      await service.asegurarSedePrincipal();

      expect(sedeModel.create).not.toHaveBeenCalled();
    });
  });
});
