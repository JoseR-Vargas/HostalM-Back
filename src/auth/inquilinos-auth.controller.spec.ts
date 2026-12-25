import {
  ConflictException,
  INestApplication,
  NotFoundException,
  UnauthorizedException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { GoogleAuthService } from './google-auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { InquilinosAuthController } from './inquilinos-auth.controller';
import { InquilinosAuthService } from './inquilinos-auth.service';

const SECRET = 'test-secret';
const SESION = { access_token: 'token', perfil: { estado: 'pendiente' } };
const REGISTRO = {
  nombre: 'Ana',
  apellido: 'Paz',
  dni: '12.345.678',
  email: 'ana@x.com',
  password: 'secreta123',
  sedeId: '64b7f0c2a1b2c3d4e5f60719',
};

describe('InquilinosAuthController', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;
  const auth = {
    registrar: jest.fn(),
    login: jest.fn(),
    perfil: jest.fn(),
    cargas: jest.fn(),
    contrato: jest.fn(),
    recibo: jest.fn(),
  };
  const google = { login: jest.fn(), registrar: jest.fn() };
  const body = (res: request.Response) =>
    res.body as { success: boolean; message: unknown; data?: unknown };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          load: [() => ({ JWT_SECRET: SECRET })],
        }),
        JwtModule.register({ secret: SECRET }),
      ],
      controllers: [InquilinosAuthController],
      providers: [
        JwtAuthGuard,
        { provide: InquilinosAuthService, useValue: auth },
        { provide: GoogleAuthService, useValue: google },
      ],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    jwt = moduleRef.get(JwtService);
  });

  afterAll(() => app.close());
  beforeEach(() => jest.resetAllMocks());

  const server = () => request(app.getHttpServer());

  it('POST /auth/inquilinos/registro answers 201 with the session, without a token', async () => {
    auth.registrar.mockResolvedValue(SESION);
    const res = await server().post('/auth/inquilinos/registro').send(REGISTRO);
    expect(res.status).toBe(201);
    expect(body(res)).toEqual({
      success: true,
      message: 'Cuenta creada',
      data: SESION,
    });
    expect(auth.registrar).toHaveBeenCalledWith(REGISTRO);
  });

  it.each([
    ['a 7-character password', { ...REGISTRO, password: '1234567' }],
    ['a 73-character password', { ...REGISTRO, password: 'x'.repeat(73) }],
    ['an invalid email', { ...REGISTRO, email: 'nope' }],
    ['an invalid sede', { ...REGISTRO, sedeId: 'abc' }],
    ['a missing DNI', { ...REGISTRO, dni: undefined }],
    ['a null name', { ...REGISTRO, nombre: null }],
  ])('registro answers 400 for %s', async (_c, payload) => {
    const res = await server().post('/auth/inquilinos/registro').send(payload);
    expect(res.status).toBe(400);
    expect(auth.registrar).not.toHaveBeenCalled();
  });

  it('registro relays the 409 messages', async () => {
    auth.registrar.mockRejectedValue(
      new ConflictException(
        'Ya hay un inquilino con ese DNI. Contactá al hostal.',
      ),
    );
    const res = await server().post('/auth/inquilinos/registro').send(REGISTRO);
    expect(res.status).toBe(409);
    expect(body(res).message).toBe(
      'Ya hay un inquilino con ese DNI. Contactá al hostal.',
    );
  });

  it('POST /auth/inquilinos/login answers 200 with the session', async () => {
    auth.login.mockResolvedValue(SESION);
    const res = await server()
      .post('/auth/inquilinos/login')
      .send({ email: 'ana@x.com', password: 'secreta123' });
    expect(res.status).toBe(200);
    expect(body(res)).toEqual({
      success: true,
      message: 'Sesión iniciada',
      data: SESION,
    });
  });

  it('login answers 401 Credenciales incorrectas', async () => {
    auth.login.mockRejectedValue(
      new UnauthorizedException('Credenciales incorrectas'),
    );
    const res = await server()
      .post('/auth/inquilinos/login')
      .send({ email: 'ana@x.com', password: 'mala' });
    expect(res.status).toBe(401);
    expect(body(res).message).toBe('Credenciales incorrectas');
  });

  it('POST /auth/google answers 200 with a session or a registroToken', async () => {
    google.login.mockResolvedValue({
      registroToken: 'r',
      nombre: 'Ana',
      apellido: 'Paz',
      email: 'a@x.com',
    });
    const res = await server()
      .post('/auth/google')
      .send({ credential: 'cred' });
    expect(res.status).toBe(200);
    expect(body(res).data).toEqual({
      registroToken: 'r',
      nombre: 'Ana',
      apellido: 'Paz',
      email: 'a@x.com',
    });
    expect(google.login).toHaveBeenCalledWith('cred');
  });

  it('POST /auth/google answers 400 without credential', async () => {
    const res = await server().post('/auth/google').send({});
    expect(res.status).toBe(400);
  });

  it('POST /auth/inquilinos/registro/google answers 201', async () => {
    google.registrar.mockResolvedValue(SESION);
    const payload = {
      registroToken: 'r',
      nombre: 'Ana',
      apellido: 'Paz',
      dni: '1',
      sedeId: REGISTRO.sedeId,
    };
    const res = await server()
      .post('/auth/inquilinos/registro/google')
      .send(payload);
    expect(res.status).toBe(201);
    expect(body(res)).toEqual({
      success: true,
      message: 'Cuenta creada',
      data: SESION,
    });
    expect(google.registrar).toHaveBeenCalledWith(payload);
  });

  describe('GET /auth/inquilinos/me', () => {
    it('answers 401 without a token', async () => {
      const res = await server().get('/auth/inquilinos/me');
      expect(res.status).toBe(401);
    });

    it('answers 403 to an admin token', async () => {
      const res = await server()
        .get('/auth/inquilinos/me')
        .set(
          'Authorization',
          `Bearer ${jwt.sign({ sub: 'a1', role: 'admin' })}`,
        );
      expect(res.status).toBe(403);
      expect(body(res).message).toBe('No tenés permiso para esta acción');
    });

    it('answers 403 to a Google registroToken', async () => {
      const token = jwt.sign({ email: 'a@x.com', purpose: 'registro-google' });
      const res = await server()
        .get('/auth/inquilinos/me')
        .set('Authorization', `Bearer ${token}`);
      expect(res.status).toBe(403);
    });

    it('returns the profile of the tenant in the token', async () => {
      auth.perfil.mockResolvedValue({ estado: 'confirmado' });
      const res = await server()
        .get('/auth/inquilinos/me')
        .set(
          'Authorization',
          `Bearer ${jwt.sign({ sub: 'u1', role: 'inquilino' })}`,
        );
      expect(res.status).toBe(200);
      expect(body(res)).toEqual({
        success: true,
        message: 'Perfil obtenido',
        data: { estado: 'confirmado' },
      });
      expect(auth.perfil).toHaveBeenCalledWith('u1');
    });
  });

  describe('GET /auth/inquilinos/me/cargas (SPEC 16)', () => {
    const ruta = '/auth/inquilinos/me/cargas';

    it('answers 401 without a token or with an expired one', async () => {
      const vencido = jwt.sign(
        { sub: 'u1', role: 'inquilino' },
        { expiresIn: -10 },
      );
      expect((await server().get(ruta)).status).toBe(401);
      const res = await server()
        .get(ruta)
        .set('Authorization', `Bearer ${vencido}`);
      expect(res.status).toBe(401);
      expect(auth.cargas).not.toHaveBeenCalled();
    });

    it('answers 403 to an admin token', async () => {
      const res = await server()
        .get(ruta)
        .set(
          'Authorization',
          `Bearer ${jwt.sign({ sub: 'a1', role: 'admin' })}`,
        );
      expect(res.status).toBe(403);
      expect(body(res).message).toBe('No tenés permiso para esta acción');
      expect(auth.cargas).not.toHaveBeenCalled();
    });

    it('relays the 401 of an inactive account', async () => {
      auth.cargas.mockRejectedValue(
        new UnauthorizedException('Invalid or expired token'),
      );
      const res = await server()
        .get(ruta)
        .set(
          'Authorization',
          `Bearer ${jwt.sign({ sub: 'u1', role: 'inquilino' })}`,
        );
      expect(res.status).toBe(401);
    });

    it('returns both lists of the tenant in the token', async () => {
      const data = {
        mediciones: [{ _id: 'm1', fechaRegistro: '2026-12-20T14:03:00.000Z' }],
        vouchers: [{ _id: 'v1', estado: 'pendiente' }],
      };
      auth.cargas.mockResolvedValue(data);
      const res = await server()
        .get(ruta)
        .set(
          'Authorization',
          `Bearer ${jwt.sign({ sub: 'u1', role: 'inquilino' })}`,
        );
      expect(res.status).toBe(200);
      expect(body(res)).toEqual({
        success: true,
        message: 'Cargas obtenidas',
        data,
      });
      expect(auth.cargas).toHaveBeenCalledWith('u1');
    });
  });

  describe('GET /auth/inquilinos/me/contrato (SPEC 17)', () => {
    const ruta = '/auth/inquilinos/me/contrato';
    const inquilino = () =>
      `Bearer ${jwt.sign({ sub: 'u1', role: 'inquilino' })}`;

    it('answers 401 without a token', async () => {
      expect((await server().get(ruta)).status).toBe(401);
      expect(auth.contrato).not.toHaveBeenCalled();
    });

    it('answers 403 to an admin token', async () => {
      const res = await server()
        .get(ruta)
        .set(
          'Authorization',
          `Bearer ${jwt.sign({ sub: 'a1', role: 'admin' })}`,
        );
      expect(res.status).toBe(403);
      expect(body(res).message).toBe('No tenés permiso para esta acción');
      expect(auth.contrato).not.toHaveBeenCalled();
    });

    it('relays the 401 of an inactive account and the 404 without contract', async () => {
      auth.contrato
        .mockRejectedValueOnce(
          new UnauthorizedException('Invalid or expired token'),
        )
        .mockRejectedValueOnce(
          new NotFoundException('Todavía no hay contrato cargado'),
        );

      const inactiva = await server()
        .get(ruta)
        .set('Authorization', inquilino());
      const sinContrato = await server()
        .get(ruta)
        .set('Authorization', inquilino());

      expect(inactiva.status).toBe(401);
      expect(sinContrato.status).toBe(404);
      expect(body(sinContrato).message).toBe('Todavía no hay contrato cargado');
    });

    it('sends the PDF of the tenant in the token, inline and no-store', async () => {
      const pdf = Buffer.from('%PDF-1.4 contrato');
      auth.contrato.mockResolvedValue({ pdf, nombre: 'contrato-12345678.pdf' });

      const res = await server()
        .get(ruta)
        .set('Authorization', inquilino())
        .buffer(true)
        .parse((response, callback) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => callback(null, Buffer.concat(chunks)));
        });

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toBe(
        'inline; filename="contrato-12345678.pdf"',
      );
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body).toEqual(pdf);
      expect(auth.contrato).toHaveBeenCalledWith('u1');
    });
  });
  describe('GET /auth/inquilinos/me/recibos/:id/archivo (SPEC 19)', () => {
    const ID = '64b7f0c2a1b2c3d4e5f60718';
    const ruta = `/auth/inquilinos/me/recibos/${ID}/archivo`;
    const inquilino = () =>
      `Bearer ${jwt.sign({ sub: 'u1', role: 'inquilino' })}`;

    it('answers 401 without a token or with an expired one', async () => {
      const vencido = jwt.sign(
        { sub: 'u1', role: 'inquilino' },
        { expiresIn: -10 },
      );
      expect((await server().get(ruta)).status).toBe(401);
      const res = await server()
        .get(ruta)
        .set('Authorization', `Bearer ${vencido}`);
      expect(res.status).toBe(401);
      expect(auth.recibo).not.toHaveBeenCalled();
    });

    it('answers 403 to an admin token', async () => {
      const res = await server()
        .get(ruta)
        .set(
          'Authorization',
          `Bearer ${jwt.sign({ sub: 'a1', role: 'admin' })}`,
        );
      expect(res.status).toBe(403);
      expect(body(res).message).toBe('No tenés permiso para esta acción');
      expect(auth.recibo).not.toHaveBeenCalled();
    });

    it('relays the 401 of an inactive account and the 404 of a receipt of another stay', async () => {
      auth.recibo
        .mockRejectedValueOnce(
          new UnauthorizedException('Invalid or expired token'),
        )
        .mockRejectedValueOnce(new NotFoundException('Recibo no encontrado'));

      const inactiva = await server()
        .get(ruta)
        .set('Authorization', inquilino());
      const ajeno = await server().get(ruta).set('Authorization', inquilino());

      expect(inactiva.status).toBe(401);
      expect(ajeno.status).toBe(404);
      expect(body(ajeno).message).toBe('Recibo no encontrado');
    });

    it('passes an invalid id to the service, which answers 404 (never 400)', async () => {
      auth.recibo.mockRejectedValue(
        new NotFoundException('Recibo no encontrado'),
      );
      const res = await server()
        .get('/auth/inquilinos/me/recibos/no-es-un-id/archivo')
        .set('Authorization', inquilino());
      expect(res.status).toBe(404);
      expect(auth.recibo).toHaveBeenCalledWith('u1', 'no-es-un-id');
    });

    it('sends the PDF of the tenant in the token, inline and no-store', async () => {
      const pdf = Buffer.from('%PDF-1.4 recibo');
      auth.recibo.mockResolvedValue({ pdf, nombre: `recibo-${ID}.pdf` });

      const res = await server()
        .get(ruta)
        .set('Authorization', inquilino())
        .buffer(true)
        .parse((response, callback) => {
          const chunks: Buffer[] = [];
          response.on('data', (chunk: Buffer) => chunks.push(chunk));
          response.on('end', () => callback(null, Buffer.concat(chunks)));
        });

      expect(res.status).toBe(200);
      expect(res.headers['content-type']).toBe('application/pdf');
      expect(res.headers['content-disposition']).toBe(
        `inline; filename="recibo-${ID}.pdf"`,
      );
      expect(res.headers['cache-control']).toBe('no-store');
      expect(res.body).toEqual(pdf);
      expect(auth.recibo).toHaveBeenCalledWith('u1', ID);
    });
  });
});
