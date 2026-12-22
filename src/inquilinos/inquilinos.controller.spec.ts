import {
  BadRequestException,
  ConflictException,
  INestApplication,
  NotFoundException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { InquilinosController } from './inquilinos.controller';
import { InquilinosService } from './inquilinos.service';

const SECRET = 'test-secret';
const ID = '64b7f0c2a1b2c3d4e5f60718';
const DATOS = {
  nombre: 'Jennifer',
  apellido: 'Martínez',
  dni: '12.345.678',
  email: 'jennifer@example.com',
};

describe('InquilinosController', () => {
  let app: INestApplication<App>;
  let token: string;
  const service = {
    crear: jest.fn(),
    actualizar: jest.fn(),
    liberar: jest.fn(),
  };
  const auth = () => ({ Authorization: `Bearer ${token}` });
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
      controllers: [InquilinosController],
      providers: [
        JwtAuthGuard,
        { provide: InquilinosService, useValue: service },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    // Same global setup as src/main.ts.
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    token = moduleRef.get(JwtService).sign({ sub: 'admin', role: 'admin' });
  });

  afterAll(() => app.close());
  beforeEach(() => {
    jest.resetAllMocks();
  });

  it.each([
    ['post', `/unidades/${ID}/inquilino`],
    ['patch', `/inquilinos/${ID}`],
    ['post', `/inquilinos/${ID}/liberar`],
  ] as const)('%s %s answers 401 without a token', async (method, url) => {
    const res = await request(app.getHttpServer())[method](url).send(DATOS);

    expect(res.status).toBe(401);
    expect(Object.values(service).every((fn) => !fn.mock.calls.length)).toBe(
      true,
    );
  });

  describe('POST /unidades/:id/inquilino', () => {
    it('creates the tenant with trimmed fields and answers 201', async () => {
      service.crear.mockResolvedValue({ _id: 'i1', ...DATOS });

      const res = await request(app.getHttpServer())
        .post(`/unidades/${ID}/inquilino`)
        .set(auth())
        .send({
          ...DATOS,
          nombre: ' Jennifer ',
          email2: 'otro@example.com',
          fechaEntrada: '2025-03-01',
        });

      expect(res.status).toBe(201);
      expect(service.crear).toHaveBeenCalledWith(ID, {
        ...DATOS,
        email2: 'otro@example.com',
        fechaEntrada: '2025-03-01',
      });
      expect(body(res)).toMatchObject({
        success: true,
        message: 'Inquilino cargado',
      });
    });

    it('accepts an empty second email', async () => {
      service.crear.mockResolvedValue({ _id: 'i1' });

      const res = await request(app.getHttpServer())
        .post(`/unidades/${ID}/inquilino`)
        .set(auth())
        .send({ ...DATOS, email2: '' });

      expect(res.status).toBe(201);
    });

    it.each([
      [{ ...DATOS, nombre: '' }],
      [{ ...DATOS, apellido: undefined }],
      [{ ...DATOS, dni: 'x'.repeat(21) }],
      [{ ...DATOS, email: 'no-es-correo' }],
      [{ ...DATOS, email2: 'no-es-correo' }],
      [{ ...DATOS, email2: null }],
      [{ ...DATOS, fechaEntrada: '01/03/2025' }],
      [{ ...DATOS, fechaEntrada: '2025-02-30' }],
      [{ ...DATOS, fechaEntrada: null }],
      [{ ...DATOS, unidad: ID }],
    ])('answers 400 for %j', async (payload) => {
      const res = await request(app.getHttpServer())
        .post(`/unidades/${ID}/inquilino`)
        .set(auth())
        .send(payload);

      expect(res.status).toBe(400);
      expect(service.crear).not.toHaveBeenCalled();
    });

    it('answers 400 for an invalid unit id', async () => {
      const res = await request(app.getHttpServer())
        .post('/unidades/abc/inquilino')
        .set(auth())
        .send(DATOS);

      expect(res.status).toBe(400);
      expect(body(res).message).toBe('Id inválido');
    });

    it.each([
      [new NotFoundException('Unidad no encontrada'), 404],
      [new ConflictException('La unidad ya tiene un inquilino'), 409],
      [new ConflictException('Ya hay un inquilino vigente con ese DNI'), 409],
      [new ConflictException('La unidad está inactiva'), 409],
      [
        new BadRequestException(
          'El segundo correo debe ser distinto del primero',
        ),
        400,
      ],
    ])('relays %s', async (error, status) => {
      service.crear.mockRejectedValue(error);

      const res = await request(app.getHttpServer())
        .post(`/unidades/${ID}/inquilino`)
        .set(auth())
        .send(DATOS);

      expect(res.status).toBe(status);
      expect(body(res).message).toBe(error.message);
    });
  });

  describe('PATCH /inquilinos/:id', () => {
    it('updates the tenant and answers 200', async () => {
      service.actualizar.mockResolvedValue({ _id: ID });

      const res = await request(app.getHttpServer())
        .patch(`/inquilinos/${ID}`)
        .set(auth())
        .send({ email2: '', apellido: 'Paz' });

      expect(res.status).toBe(200);
      expect(service.actualizar).toHaveBeenCalledWith(ID, {
        email2: '',
        apellido: 'Paz',
      });
      expect(body(res)).toMatchObject({
        success: true,
        message: 'Inquilino actualizado',
      });
    });

    it.each([
      [{ nombre: null }],
      [{ apellido: null }],
      [{ dni: null }],
      [{ email: null }],
      [{ email2: null }],
      [{ fechaEntrada: null }],
      [{ email: 'mal' }],
      [{ fechaSalida: '2026-01-01' }],
    ])('answers 400 for %j', async (payload) => {
      const res = await request(app.getHttpServer())
        .patch(`/inquilinos/${ID}`)
        .set(auth())
        .send(payload);

      expect(res.status).toBe(400);
      expect(service.actualizar).not.toHaveBeenCalled();
    });

    it('relays 404 and 409', async () => {
      service.actualizar
        .mockRejectedValueOnce(new NotFoundException('Inquilino no encontrado'))
        .mockRejectedValueOnce(new ConflictException('La estadía ya terminó'));

      const notFound = await request(app.getHttpServer())
        .patch(`/inquilinos/${ID}`)
        .set(auth())
        .send({ nombre: 'X' });
      const ended = await request(app.getHttpServer())
        .patch(`/inquilinos/${ID}`)
        .set(auth())
        .send({ nombre: 'X' });

      expect(notFound.status).toBe(404);
      expect(body(notFound).message).toBe('Inquilino no encontrado');
      expect(ended.status).toBe(409);
      expect(body(ended).message).toBe('La estadía ya terminó');
    });
  });

  describe('POST /inquilinos/:id/liberar', () => {
    it('closes the stay and answers 200', async () => {
      service.liberar.mockResolvedValue({ _id: ID });

      const res = await request(app.getHttpServer())
        .post(`/inquilinos/${ID}/liberar`)
        .set(auth())
        .send({ fechaSalida: '2026-12-20' });

      expect(res.status).toBe(200);
      expect(service.liberar).toHaveBeenCalledWith(ID, {
        fechaSalida: '2026-12-20',
      });
      expect(body(res)).toMatchObject({
        success: true,
        message: 'Unidad liberada',
      });
    });

    it('accepts an empty body (today)', async () => {
      service.liberar.mockResolvedValue({ _id: ID });

      const res = await request(app.getHttpServer())
        .post(`/inquilinos/${ID}/liberar`)
        .set(auth())
        .send({});

      expect(res.status).toBe(200);
      expect(service.liberar).toHaveBeenCalledWith(ID, {});
    });

    it.each([[{ fechaSalida: null }], [{ fechaSalida: 'ayer' }]])(
      'answers 400 for %j',
      async (payload) => {
        const res = await request(app.getHttpServer())
          .post(`/inquilinos/${ID}/liberar`)
          .set(auth())
          .send(payload);

        expect(res.status).toBe(400);
        expect(service.liberar).not.toHaveBeenCalled();
      },
    );

    it('relays the 400 for a move-out date before the move-in date', async () => {
      service.liberar.mockRejectedValue(
        new BadRequestException(
          'La fecha de salida no puede ser anterior a la de entrada',
        ),
      );

      const res = await request(app.getHttpServer())
        .post(`/inquilinos/${ID}/liberar`)
        .set(auth())
        .send({ fechaSalida: '2020-01-01' });

      expect(res.status).toBe(400);
      expect(body(res).message).toBe(
        'La fecha de salida no puede ser anterior a la de entrada',
      );
    });
  });
});
