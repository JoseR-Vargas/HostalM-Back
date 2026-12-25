import {
  BadRequestException,
  ConflictException,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import * as bcrypt from 'bcryptjs';
import { InquilinosService } from '../inquilinos/inquilinos.service';
import { InquilinosAuthService } from './inquilinos-auth.service';
import { User } from './schemas/user.schema';

const PERFIL = { nombre: 'Ana', estado: 'pendiente' };
const DATOS = {
  nombre: 'Ana',
  apellido: 'Paz',
  dni: '12.345.678',
  email: 'Ana@X.com',
  password: 'secreta123',
  sedeId: '64b7f0c2a1b2c3d4e5f60719',
};

const duplicateKeyOn = (field: string) =>
  Object.assign(new Error('E11000'), {
    code: 11000,
    keyPattern: { [field]: 1 },
  });

describe('InquilinosAuthService', () => {
  let service: InquilinosAuthService;
  const userModel = {
    exists: jest.fn(),
    create: jest.fn(),
    findOne: jest.fn(),
    findById: jest.fn(),
    updateOne: jest.fn(),
  };
  const inquilinos = {
    vigentePorDni: jest.fn(),
    cargasDeEstadia: jest.fn(),
    contratoDeCuenta: jest.fn(),
    reciboDeCuenta: jest.fn(),
    crearEnSede: jest.fn(),
    eliminar: jest.fn(),
    perfilPorDni: jest.fn(),
  };
  const jwt = { sign: jest.fn() };

  beforeEach(async () => {
    jest.resetAllMocks();
    const moduleRef = await Test.createTestingModule({
      providers: [
        InquilinosAuthService,
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: InquilinosService, useValue: inquilinos },
        { provide: JwtService, useValue: jwt },
      ],
    }).compile();
    service = moduleRef.get(InquilinosAuthService);
    jwt.sign.mockReturnValue('token');
    inquilinos.perfilPorDni.mockResolvedValue(PERFIL);
    userModel.create.mockImplementation((data: object) =>
      Promise.resolve({ _id: 'u1', ...data }),
    );
    inquilinos.crearEnSede.mockResolvedValue({ _id: 'i1' });
  });

  describe('registrar (password)', () => {
    it('rule 5: creates the account and a pending stay, and starts the session', async () => {
      userModel.exists.mockResolvedValue(null);
      inquilinos.vigentePorDni.mockResolvedValue(null);

      await expect(service.registrar(DATOS)).resolves.toEqual({
        access_token: 'token',
        perfil: PERFIL,
      });

      expect(inquilinos.crearEnSede).toHaveBeenCalledWith({
        nombre: 'Ana',
        apellido: 'Paz',
        dni: '12.345.678',
        email: 'ana@x.com',
        sedeId: DATOS.sedeId,
      });
      const cuenta = (
        userModel.create.mock.calls as unknown[][]
      )[0][0] as Record<string, unknown>;
      expect(cuenta).toMatchObject({
        email: 'ana@x.com',
        role: 'inquilino',
        dniNormalizado: '12345678',
        isActive: true,
      });
      await expect(
        bcrypt.compare('secreta123', cuenta.password as string),
      ).resolves.toBe(true);
      expect(jwt.sign).toHaveBeenCalledWith(
        { sub: 'u1', email: 'ana@x.com', role: 'inquilino' },
        { expiresIn: '7d' },
      );
      expect(inquilinos.perfilPorDni).toHaveBeenCalledWith(
        '12345678',
        'ana@x.com',
      );
    });

    it('rule 1: answers 409 Ya hay una cuenta con ese correo', async () => {
      userModel.exists.mockResolvedValueOnce({ _id: 'u0' });
      await expect(service.registrar(DATOS)).rejects.toThrow(
        new ConflictException('Ya hay una cuenta con ese correo'),
      );
      expect(userModel.exists).toHaveBeenCalledWith({ email: 'ana@x.com' });
      expect(inquilinos.crearEnSede).not.toHaveBeenCalled();
    });

    it('rule 2: answers 409 Ya hay una cuenta con ese DNI', async () => {
      userModel.exists
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ _id: 'u0' });
      await expect(service.registrar(DATOS)).rejects.toThrow(
        new ConflictException('Ya hay una cuenta con ese DNI'),
      );
      expect(userModel.exists).toHaveBeenLastCalledWith({
        dniNormalizado: '12345678',
      });
    });

    it('rule 3: links to the current stay with the same DNI and email', async () => {
      userModel.exists.mockResolvedValue(null);
      inquilinos.vigentePorDni.mockResolvedValue({ email: 'ana@x.com' });

      await service.registrar({ ...DATOS, dni: '12345678' });

      expect(inquilinos.crearEnSede).not.toHaveBeenCalled();
      expect(userModel.create).toHaveBeenCalledWith(
        expect.objectContaining({ dniNormalizado: '12345678' }),
      );
    });

    it('rule 4: answers 409 when the current stay with that DNI has another email', async () => {
      userModel.exists.mockResolvedValue(null);
      inquilinos.vigentePorDni.mockResolvedValue({ email: 'otra@x.com' });

      await expect(service.registrar(DATOS)).rejects.toThrow(
        new ConflictException(
          'Ya hay un inquilino con ese DNI. Contactá al hostal.',
        ),
      );
      expect(userModel.create).not.toHaveBeenCalled();
      expect(inquilinos.crearEnSede).not.toHaveBeenCalled();
    });

    it('undoes the pending stay when the account cannot be created', async () => {
      userModel.exists.mockResolvedValue(null);
      inquilinos.vigentePorDni.mockResolvedValue(null);
      userModel.create.mockRejectedValue(duplicateKeyOn('email'));

      await expect(service.registrar(DATOS)).rejects.toThrow(
        new ConflictException('Ya hay una cuenta con ese correo'),
      );
      expect(inquilinos.eliminar).toHaveBeenCalledWith('i1');
    });

    it('answers 400 for a DNI with nothing left after normalizing', async () => {
      await expect(service.registrar({ ...DATOS, dni: '. -' })).rejects.toThrow(
        new BadRequestException('El DNI no es válido'),
      );
    });
  });

  describe('login', () => {
    const cuenta = async (fields: object = {}) => ({
      _id: 'u1',
      email: 'ana@x.com',
      role: 'inquilino',
      dniNormalizado: '1',
      password: await bcrypt.hash('secreta123', 4),
      ...fields,
    });

    it('starts the session of a tenant account', async () => {
      userModel.findOne.mockResolvedValue(await cuenta());

      await expect(
        service.login({ email: 'ANA@x.com', password: 'secreta123' }),
      ).resolves.toEqual({ access_token: 'token', perfil: PERFIL });
      expect(userModel.findOne).toHaveBeenCalledWith({
        email: 'ana@x.com',
        role: 'inquilino',
        isActive: true,
      });
      expect(userModel.updateOne).toHaveBeenCalledWith(
        { _id: 'u1' },
        { $set: { lastLogin: expect.any(Date) as unknown } },
      );
    });

    it.each([
      ['a wrong password', () => cuenta(), 'otra-clave'],
      [
        'no account (or an admin one)',
        () => Promise.resolve(null),
        'secreta123',
      ],
      [
        'a Google-only account',
        () => cuenta({ password: undefined }),
        'secreta123',
      ],
    ])(
      'answers 401 Credenciales incorrectas for %s',
      async (_c, found, password) => {
        userModel.findOne.mockResolvedValue(await found());
        await expect(
          service.login({ email: 'ana@x.com', password }),
        ).rejects.toThrow(
          new UnauthorizedException('Credenciales incorrectas'),
        );
        expect(jwt.sign).not.toHaveBeenCalled();
      },
    );
  });

  describe('perfil', () => {
    it('reads the profile of the account in the token', async () => {
      userModel.findById.mockResolvedValue({
        role: 'inquilino',
        dniNormalizado: '1',
        email: 'ana@x.com',
        isActive: true,
      });
      await expect(service.perfil('u1')).resolves.toBe(PERFIL);
      expect(inquilinos.perfilPorDni).toHaveBeenCalledWith('1', 'ana@x.com');
    });

    it('answers 401 when the account no longer exists', async () => {
      userModel.findById.mockResolvedValue(null);
      await expect(service.perfil('u1')).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('contrato (SPEC 17)', () => {
    const CONTRATO = { pdf: Buffer.from('%PDF-'), nombre: 'contrato-1.pdf' };

    it('reads the contract of the account in the token', async () => {
      userModel.findById.mockResolvedValue({
        role: 'inquilino',
        dniNormalizado: '1',
        email: 'ana@x.com',
        isActive: true,
      });
      inquilinos.contratoDeCuenta.mockResolvedValue(CONTRATO);
      await expect(service.contrato('u1')).resolves.toBe(CONTRATO);
      expect(inquilinos.contratoDeCuenta).toHaveBeenCalledWith(
        '1',
        'ana@x.com',
      );
    });

    it.each([
      ['no longer exists', null],
      ['is inactive', { role: 'inquilino', isActive: false, email: 'a@x.com' }],
      ['is not a tenant', { role: 'admin', isActive: true, email: 'a@x.com' }],
    ])('answers 401 when the account %s', async (_caso, cuenta) => {
      userModel.findById.mockResolvedValue(cuenta);
      await expect(service.contrato('u1')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(inquilinos.contratoDeCuenta).not.toHaveBeenCalled();
    });
  });

  describe('recibo (SPEC 19)', () => {
    const RECIBO = { pdf: Buffer.from('%PDF-'), nombre: 'recibo-r1.pdf' };

    it('reads the receipt of the account in the token', async () => {
      userModel.findById.mockResolvedValue({
        role: 'inquilino',
        dniNormalizado: '1',
        email: 'ana@x.com',
        isActive: true,
      });
      inquilinos.reciboDeCuenta.mockResolvedValue(RECIBO);
      await expect(service.recibo('u1', 'r1')).resolves.toBe(RECIBO);
      expect(inquilinos.reciboDeCuenta).toHaveBeenCalledWith(
        '1',
        'ana@x.com',
        'r1',
      );
    });

    it.each([
      ['no longer exists', null],
      ['is inactive', { role: 'inquilino', isActive: false, email: 'a@x.com' }],
      ['is not a tenant', { role: 'admin', isActive: true, email: 'a@x.com' }],
    ])('answers 401 when the account %s', async (_caso, cuenta) => {
      userModel.findById.mockResolvedValue(cuenta);
      await expect(service.recibo('u1', 'r1')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(inquilinos.reciboDeCuenta).not.toHaveBeenCalled();
    });
  });

  describe('cargas (SPEC 16)', () => {
    const CARGAS = { mediciones: [{ _id: 'm1' }], vouchers: [] };

    it('reads the history of the account in the token', async () => {
      userModel.findById.mockResolvedValue({
        role: 'inquilino',
        dniNormalizado: '1',
        email: 'ana@x.com',
        isActive: true,
      });
      inquilinos.cargasDeEstadia.mockResolvedValue(CARGAS);
      await expect(service.cargas('u1')).resolves.toBe(CARGAS);
      expect(inquilinos.cargasDeEstadia).toHaveBeenCalledWith('1', 'ana@x.com');
    });

    it.each([
      ['no longer exists', null],
      ['is inactive', { role: 'inquilino', isActive: false, email: 'a@x.com' }],
      ['is not a tenant', { role: 'admin', isActive: true, email: 'a@x.com' }],
    ])('answers 401 when the account %s', async (_caso, cuenta) => {
      userModel.findById.mockResolvedValue(cuenta);
      await expect(service.cargas('u1')).rejects.toThrow(UnauthorizedException);
      expect(inquilinos.cargasDeEstadia).not.toHaveBeenCalled();
    });
  });
});
