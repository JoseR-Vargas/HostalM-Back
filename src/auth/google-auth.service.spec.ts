import {
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { GoogleAuthService } from './google-auth.service';
import { InquilinosAuthService } from './inquilinos-auth.service';
import { User } from './schemas/user.schema';

const verifyIdToken = jest.fn();
jest.mock('google-auth-library', () => ({
  OAuth2Client: jest.fn().mockImplementation(() => ({ verifyIdToken })),
}));

const CLIENT_ID = 'client.apps.googleusercontent.com';
const SESION = { access_token: 'token', perfil: { estado: 'pendiente' } };
const PAYLOAD = {
  sub: 'google-1',
  email: 'Ana@Gmail.com',
  email_verified: true,
  given_name: 'Ana',
  family_name: 'Paz',
};

describe('GoogleAuthService', () => {
  let service: GoogleAuthService;
  let clientId: string | undefined;
  const userModel = { findOne: jest.fn() };
  const inquilinosAuth = { sesion: jest.fn(), crearCuenta: jest.fn() };
  const jwt = new JwtService({ secret: 'test-secret' });

  const ticket = (payload: object) =>
    verifyIdToken.mockResolvedValue({ getPayload: () => payload });

  beforeEach(async () => {
    jest.clearAllMocks();
    clientId = CLIENT_ID;
    const moduleRef = await Test.createTestingModule({
      providers: [
        GoogleAuthService,
        { provide: getModelToken(User.name), useValue: userModel },
        { provide: InquilinosAuthService, useValue: inquilinosAuth },
        { provide: JwtService, useValue: jwt },
        { provide: ConfigService, useValue: { get: () => clientId } },
      ],
    }).compile();
    service = moduleRef.get(GoogleAuthService);
    inquilinosAuth.sesion.mockResolvedValue(SESION);
    inquilinosAuth.crearCuenta.mockResolvedValue(SESION);
  });

  describe('login', () => {
    it('verifies the ID token against GOOGLE_CLIENT_ID', async () => {
      ticket(PAYLOAD);
      userModel.findOne.mockResolvedValue({
        role: 'inquilino',
        isActive: true,
        googleId: 'google-1',
      });

      await expect(service.login('cred')).resolves.toBe(SESION);
      expect(verifyIdToken).toHaveBeenCalledWith({
        idToken: 'cred',
        audience: CLIENT_ID,
      });
      expect(userModel.findOne).toHaveBeenCalledWith({ googleId: 'google-1' });
    });

    it('links Google to a tenant account with the same email', async () => {
      ticket(PAYLOAD);
      const cuenta = {
        role: 'inquilino',
        isActive: true,
        googleId: undefined as string | undefined,
        save: jest.fn(),
      };
      userModel.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce(cuenta);

      await expect(service.login('cred')).resolves.toBe(SESION);
      expect(userModel.findOne).toHaveBeenLastCalledWith({
        email: 'ana@gmail.com',
      });
      expect(cuenta.googleId).toBe('google-1');
      expect(cuenta.save).toHaveBeenCalled();
      expect(inquilinosAuth.sesion).toHaveBeenCalledWith(cuenta);
    });

    it('first time: returns a 15-minute registroToken and the names from Google', async () => {
      ticket(PAYLOAD);
      userModel.findOne.mockResolvedValue(null);

      const res = await service.login('cred');

      expect(res).toEqual({
        registroToken: expect.any(String) as unknown,
        nombre: 'Ana',
        apellido: 'Paz',
        email: 'ana@gmail.com',
      });
      const datos = jwt.verify<
        Record<string, unknown> & { exp: number; iat: number }
      >((res as { registroToken: string }).registroToken);
      expect(datos).toMatchObject({
        email: 'ana@gmail.com',
        nombre: 'Ana',
        apellido: 'Paz',
        googleId: 'google-1',
        purpose: 'registro-google',
      });
      expect(datos.exp - datos.iat).toBe(15 * 60);
    });

    it.each([
      [
        'an invalid token',
        () => verifyIdToken.mockRejectedValue(new Error('bad')),
      ],
      [
        'an unverified email',
        () => ticket({ ...PAYLOAD, email_verified: false }),
      ],
      [
        'a payload without email',
        () => ticket({ ...PAYLOAD, email: undefined }),
      ],
    ])(
      'answers 401 No se pudo iniciar sesión con Google for %s',
      async (_c, setup) => {
        setup();
        await expect(service.login('cred')).rejects.toThrow(
          new UnauthorizedException('No se pudo iniciar sesión con Google'),
        );
      },
    );

    it('answers 401 for the admin email', async () => {
      ticket(PAYLOAD);
      userModel.findOne
        .mockResolvedValueOnce(null)
        .mockResolvedValueOnce({ role: 'admin', isActive: true });
      await expect(service.login('cred')).rejects.toThrow(
        new UnauthorizedException('No se pudo iniciar sesión con Google'),
      );
      expect(inquilinosAuth.sesion).not.toHaveBeenCalled();
    });

    it('answers 401 when the email account is linked to another Google user', async () => {
      ticket(PAYLOAD);
      userModel.findOne.mockResolvedValueOnce(null).mockResolvedValueOnce({
        role: 'inquilino',
        isActive: true,
        googleId: 'otro',
      });
      await expect(service.login('cred')).rejects.toThrow(
        UnauthorizedException,
      );
    });

    it('answers 503 without GOOGLE_CLIENT_ID', async () => {
      clientId = undefined;
      await expect(service.login('cred')).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(verifyIdToken).not.toHaveBeenCalled();
    });
  });

  describe('registrar', () => {
    const datos = {
      nombre: 'Ana María',
      apellido: 'Paz',
      dni: '1.000',
      sedeId: '64b7f0c2a1b2c3d4e5f60719',
    };
    const registroToken = (payload: object, expiresIn: number = 900) =>
      jwt.sign(payload, { expiresIn });

    it('creates the account with the email and Google id of the token', async () => {
      const token = registroToken({
        email: 'ana@gmail.com',
        nombre: 'Ana',
        apellido: 'Paz',
        googleId: 'google-1',
        purpose: 'registro-google',
      });

      await expect(
        service.registrar({ ...datos, registroToken: token }),
      ).resolves.toBe(SESION);
      expect(inquilinosAuth.crearCuenta).toHaveBeenCalledWith({
        ...datos,
        email: 'ana@gmail.com',
        googleId: 'google-1',
      });
    });

    it.each([
      [
        'an expired token',
        () =>
          registroToken(
            { email: 'a@x.com', googleId: 'g', purpose: 'registro-google' },
            -10,
          ),
      ],
      [
        'a session token',
        () => registroToken({ sub: 'u1', role: 'inquilino' }),
      ],
      ['garbage', () => 'not-a-jwt'],
    ])(
      'answers 401 El registro con Google venció for %s',
      async (_c, token) => {
        await expect(
          service.registrar({ ...datos, registroToken: token() }),
        ).rejects.toThrow(
          new UnauthorizedException(
            'El registro con Google venció; volvé a intentarlo',
          ),
        );
        expect(inquilinosAuth.crearCuenta).not.toHaveBeenCalled();
      },
    );
  });
});
