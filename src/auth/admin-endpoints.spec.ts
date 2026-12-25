import { INestApplication, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { CalculosMedidorController } from '../calculos-medidor/calculos-medidor.controller';
import { CalculosMedidorService } from '../calculos-medidor/calculos-medidor.service';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { ContadoresController } from '../contadores/contadores.controller';
import { ContadoresService } from '../contadores/contadores.service';
import { ComprobantesController } from '../comprobantes/comprobantes.controller';
import { ComprobantesEnviadosService } from '../comprobantes/comprobantes-enviados.service';
import { MailService } from '../comprobantes/mail.service';
import { InquilinosController } from '../inquilinos/inquilinos.controller';
import { InquilinosService } from '../inquilinos/inquilinos.service';
import { SedesController } from '../sedes/sedes.controller';
import { SedesService } from '../sedes/sedes.service';
import { UnidadesController } from '../sedes/unidades.controller';
import { UploadsController } from '../uploads/uploads.controller';
import { VouchersController } from '../vouchers/vouchers.controller';
import { VouchersService } from '../vouchers/vouchers.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';

const SECRET = 'test-secret';
const ID = '64b7f0c2a1b2c3d4e5f60718';

/** The legacy contadores module and the legacy files under /uploads: admin only, never anonymous. */
const LEGACY_ENDPOINTS = [
  ['post', '/contadores'],
  ['get', '/contadores'],
  ['get', '/contadores/habitacion/3'],
  ['get', '/contadores/dni/123'],
  ['get', '/contadores/dashboard/stats'],
  ['get', '/contadores/luz/stats'],
  ['get', `/contadores/${ID}/foto/foto.jpg`],
  ['get', '/uploads/vouchers/foto.jpeg'],
  ['get', '/uploads/contadores/foto.jpeg'],
] as const;

/** Every admin endpoint, including the SPEC 05 tenant management ones. */
const ADMIN_ENDPOINTS = [
  ['get', '/sedes'],
  ['post', '/sedes'],
  ['patch', `/sedes/${ID}`],
  ['post', `/sedes/${ID}/unidades`],
  ['patch', `/unidades/${ID}`],
  ['post', `/unidades/${ID}/inquilino`],
  ['patch', `/inquilinos/${ID}`],
  ['post', `/inquilinos/${ID}/liberar`],
  ['get', '/inquilinos'],
  ['post', '/inquilinos'],
  ['post', `/inquilinos/${ID}/reset-password`],
  ['delete', `/inquilinos/${ID}`],
  ['put', `/inquilinos/${ID}/contrato`],
  ['get', `/inquilinos/${ID}/contrato`],
  ['delete', `/inquilinos/${ID}/contrato`],
  ['post', '/comprobantes/enviar'],
  ['get', '/calculos-medidor'],
  ['get', '/calculos-medidor/habitacion/3'],
  ['get', '/calculos-medidor/dni/123'],
  ['get', `/calculos-medidor/${ID}`],
  ['get', '/calculos-medidor/estadisticas/habitacion/3'],
  ['get', `/calculos-medidor/${ID}/foto-anterior`],
  ['get', `/calculos-medidor/${ID}/foto-actual`],
  ['delete', `/calculos-medidor/${ID}`],
  ['get', '/vouchers'],
  ['get', '/vouchers/dni/123'],
  ['get', '/vouchers/habitacion/3'],
  ['get', `/vouchers/${ID}/image/foto.jpg`],
  ...LEGACY_ENDPOINTS,
] as const;

/** Uploads (SPEC 08): a tenant or an admin, never anonymous. */
const UPLOAD_ENDPOINTS = ['/calculos-medidor', '/vouchers'] as const;

/** Any mocked method resolves to an empty value: these tests only look at the guards. */
const anyService = () =>
  new Proxy(
    {},
    {
      // `then` must stay undefined, or Nest would await the mock as a promise.
      get: (_target, prop) =>
        prop === 'then' || typeof prop === 'symbol'
          ? undefined
          : jest.fn().mockResolvedValue([]),
    },
  );

describe('Admin endpoints (roles)', () => {
  let app: INestApplication<App>;
  let jwt: JwtService;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          load: [() => ({ JWT_SECRET: SECRET })],
        }),
        JwtModule.register({ secret: SECRET }),
      ],
      controllers: [
        SedesController,
        UnidadesController,
        InquilinosController,
        ComprobantesController,
        CalculosMedidorController,
        VouchersController,
        ContadoresController,
        UploadsController,
      ],
      providers: [
        JwtAuthGuard,
        { provide: SedesService, useValue: anyService() },
        { provide: InquilinosService, useValue: anyService() },
        { provide: MailService, useValue: anyService() },
        { provide: ComprobantesEnviadosService, useValue: anyService() },
        { provide: CalculosMedidorService, useValue: anyService() },
        { provide: VouchersService, useValue: anyService() },
        { provide: ContadoresService, useValue: anyService() },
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

  const call = (
    method: (typeof ADMIN_ENDPOINTS)[number][0],
    url: string,
    role?: string,
  ): request.Test =>
    request(app.getHttpServer())
      [method](url)
      .set('Authorization', `Bearer ${jwt.sign({ sub: 'u1', role })}`);

  it.each(ADMIN_ENDPOINTS)(
    '%s %s answers 403 to a tenant token',
    async (method, url) => {
      const res = await call(method, url, 'inquilino');
      expect(res.status).toBe(403);
      expect(res.body).toMatchObject({
        success: false,
        message: 'No tenés permiso para esta acción',
      });
    },
  );

  it.each(ADMIN_ENDPOINTS)(
    '%s %s answers 403 to a token without role',
    async (method, url) => {
      const res = await call(method, url);
      expect(res.status).toBe(403);
    },
  );

  it.each(ADMIN_ENDPOINTS)(
    '%s %s lets an admin token through the guards',
    async (method, url) => {
      const res = await call(method, url, 'admin');
      expect([401, 403]).not.toContain(res.status);
    },
  );

  it.each(LEGACY_ENDPOINTS)(
    '%s %s answers 401 without a token',
    async (method, url) => {
      const res = await request(app.getHttpServer())[method](url);
      expect(res.status).toBe(401);
    },
  );

  it.each(UPLOAD_ENDPOINTS)(
    'POST %s answers 401 without a token',
    async (url) => {
      const res = await request(app.getHttpServer()).post(url);
      expect(res.status).toBe(401);
    },
  );

  it.each(UPLOAD_ENDPOINTS)(
    'POST %s lets tenant and admin tokens through the guards',
    async (url) => {
      for (const role of ['inquilino', 'admin']) {
        const res = await call('post', url, role);
        expect([401, 403]).not.toContain(res.status);
      }
    },
  );

  it.each(UPLOAD_ENDPOINTS)(
    'POST %s answers 403 to a token without role',
    async (url) => {
      const res = await call('post', url);
      expect(res.status).toBe(403);
    },
  );
});
