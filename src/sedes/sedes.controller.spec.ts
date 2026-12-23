import {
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
import { SedesController } from './sedes.controller';
import { SedesService } from './sedes.service';
import { UnidadesController } from './unidades.controller';

const SECRET = 'test-secret';
const ID = '64b7f0c2a1b2c3d4e5f60718';

describe('SedesController and UnidadesController', () => {
  let app: INestApplication<App>;
  let token: string;
  const service = {
    listar: jest.fn(),
    opciones: jest.fn(),
    crearSede: jest.fn(),
    actualizarSede: jest.fn(),
    crearUnidad: jest.fn(),
    actualizarUnidad: jest.fn(),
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
      controllers: [SedesController, UnidadesController],
      providers: [JwtAuthGuard, { provide: SedesService, useValue: service }],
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

  describe('authentication', () => {
    it.each([
      ['get', '/sedes'],
      ['post', '/sedes'],
      ['patch', `/sedes/${ID}`],
      ['post', `/sedes/${ID}/unidades`],
      ['patch', `/unidades/${ID}`],
    ] as const)('%s %s answers 401 without a token', async (method, url) => {
      const res = await request(app.getHttpServer())[method](url).send({});

      expect(res.status).toBe(401);
      expect(Object.values(service).every((fn) => !fn.mock.calls.length)).toBe(
        true,
      );
    });

    it('answers 401 with a token signed by another secret', async () => {
      const forged = new JwtService({ secret: 'other' }).sign({ sub: 'x' });

      const res = await request(app.getHttpServer())
        .get('/sedes')
        .set('Authorization', `Bearer ${forged}`);

      expect(res.status).toBe(401);
    });
  });

  describe('GET /sedes', () => {
    it('returns every sede from the service', async () => {
      service.listar.mockResolvedValue([
        { nombre: 'Hostal Mayelewoo', unidades: [] },
      ]);

      const res = await request(app.getHttpServer()).get('/sedes').set(auth());

      expect(res.status).toBe(200);
      expect(body(res)).toEqual({
        success: true,
        message: 'Sedes obtenidas',
        data: [{ nombre: 'Hostal Mayelewoo', unidades: [] }],
      });
    });
  });

  describe('POST /sedes', () => {
    it('creates the sede with trimmed fields and answers 201', async () => {
      service.crearSede.mockResolvedValue({ _id: ID, nombre: 'Apart Centro' });

      const res = await request(app.getHttpServer())
        .post('/sedes')
        .set(auth())
        .send({ nombre: ' Apart Centro ', direccion: ' Calle 1 ' });

      expect(res.status).toBe(201);
      expect(service.crearSede).toHaveBeenCalledWith({
        nombre: 'Apart Centro',
        direccion: 'Calle 1',
      });
      expect(body(res)).toMatchObject({
        success: true,
        message: 'Sede creada',
      });
    });

    it.each([
      [{ nombre: 'A' }],
      [{ direccion: 'B' }],
      [{ nombre: '   ', direccion: 'B' }],
      [{ nombre: 'A', direccion: '' }],
      [{ nombre: 'x'.repeat(101), direccion: 'B' }],
      [{ nombre: 'A', direccion: 'x'.repeat(201) }],
      [{ nombre: 'A', direccion: 'B', principal: true }],
    ])('answers 400 for %p', async (payload) => {
      const res = await request(app.getHttpServer())
        .post('/sedes')
        .set(auth())
        .send(payload);

      expect(res.status).toBe(400);
      expect(service.crearSede).not.toHaveBeenCalled();
    });

    it('relays the 409 for a duplicated name', async () => {
      service.crearSede.mockRejectedValue(
        new ConflictException('Ya existe una sede con ese nombre'),
      );

      const res = await request(app.getHttpServer())
        .post('/sedes')
        .set(auth())
        .send({ nombre: 'hostal mayelewoo', direccion: 'B' });

      expect(res.status).toBe(409);
      expect(body(res)).toMatchObject({
        success: false,
        message: 'Ya existe una sede con ese nombre',
      });
    });
  });

  describe('PATCH /sedes/:id', () => {
    it('updates the sede and answers 200', async () => {
      service.actualizarSede.mockResolvedValue({ _id: ID, activa: false });

      const res = await request(app.getHttpServer())
        .patch(`/sedes/${ID}`)
        .set(auth())
        .send({ activa: false });

      expect(res.status).toBe(200);
      expect(service.actualizarSede).toHaveBeenCalledWith(ID, {
        activa: false,
      });
      expect(body(res)).toMatchObject({
        success: true,
        message: 'Sede actualizada',
      });
    });

    it('answers 400 for an id that is not an ObjectId', async () => {
      const res = await request(app.getHttpServer())
        .patch('/sedes/not-an-id')
        .set(auth())
        .send({ activa: false });

      expect(res.status).toBe(400);
      expect(body(res).message).toBe('Id inválido');
      expect(service.actualizarSede).not.toHaveBeenCalled();
    });

    it('relays the 409 when the new name is taken', async () => {
      service.actualizarSede.mockRejectedValue(
        new ConflictException('Ya existe una sede con ese nombre'),
      );

      const res = await request(app.getHttpServer())
        .patch(`/sedes/${ID}`)
        .set(auth())
        .send({ nombre: 'Hostal Mayelewoo' });

      expect(res.status).toBe(409);
      expect(body(res).message).toBe('Ya existe una sede con ese nombre');
    });

    it('answers 400 for a non-boolean activa', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/sedes/${ID}`)
        .set(auth())
        .send({ activa: 'no' });

      expect(res.status).toBe(400);
    });

    it('relays the 404', async () => {
      service.actualizarSede.mockRejectedValue(
        new NotFoundException('Sede no encontrada'),
      );

      const res = await request(app.getHttpServer())
        .patch(`/sedes/${ID}`)
        .set(auth())
        .send({ nombre: 'X' });

      expect(res.status).toBe(404);
      expect(body(res).message).toBe('Sede no encontrada');
    });
  });

  describe('PATCH with null fields', () => {
    it.each([
      [`/sedes/${ID}`, { nombre: null }],
      [`/sedes/${ID}`, { direccion: null }],
      [`/sedes/${ID}`, { activa: null }],
      [`/unidades/${ID}`, { identificador: null }],
      [`/unidades/${ID}`, { tipo: null }],
      [`/unidades/${ID}`, { activa: null }],
    ])('PATCH %s with %j answers 400', async (url, payload) => {
      const res = await request(app.getHttpServer())
        .patch(url)
        .set(auth())
        .send(payload);

      expect(res.status).toBe(400);
      expect(service.actualizarSede).not.toHaveBeenCalled();
      expect(service.actualizarUnidad).not.toHaveBeenCalled();
    });
  });

  describe('POST /sedes/:id/unidades', () => {
    it('creates the unit and answers 201', async () => {
      service.crearUnidad.mockResolvedValue({ _id: 'u1', tipo: 'habitacion' });

      const res = await request(app.getHttpServer())
        .post(`/sedes/${ID}/unidades`)
        .set(auth())
        .send({ tipo: 'habitacion', identificador: '3' });

      expect(res.status).toBe(201);
      expect(service.crearUnidad).toHaveBeenCalledWith(ID, {
        tipo: 'habitacion',
        identificador: '3',
      });
      expect(body(res)).toMatchObject({
        success: true,
        message: 'Unidad creada',
      });
    });

    it.each([
      [{ tipo: 'suite', identificador: '3' }],
      [{ identificador: '3' }],
      [{ tipo: 'habitacion', identificador: ' ' }],
      [{ tipo: 'habitacion', identificador: 'x'.repeat(101) }],
    ])('answers 400 for %p', async (payload) => {
      const res = await request(app.getHttpServer())
        .post(`/sedes/${ID}/unidades`)
        .set(auth())
        .send(payload);

      expect(res.status).toBe(400);
      expect(service.crearUnidad).not.toHaveBeenCalled();
    });

    it('relays the 409 for an inactive sede', async () => {
      service.crearUnidad.mockRejectedValue(
        new ConflictException('La sede está inactiva'),
      );

      const res = await request(app.getHttpServer())
        .post(`/sedes/${ID}/unidades`)
        .set(auth())
        .send({ tipo: 'habitacion', identificador: '3' });

      expect(res.status).toBe(409);
      expect(body(res).message).toBe('La sede está inactiva');
    });
  });

  describe('PATCH /unidades/:id', () => {
    it('updates the unit and answers 200', async () => {
      service.actualizarUnidad.mockResolvedValue({ _id: ID, activa: true });

      const res = await request(app.getHttpServer())
        .patch(`/unidades/${ID}`)
        .set(auth())
        .send({ tipo: 'apartamento', identificador: '2A', activa: true });

      expect(res.status).toBe(200);
      expect(service.actualizarUnidad).toHaveBeenCalledWith(ID, {
        tipo: 'apartamento',
        identificador: '2A',
        activa: true,
      });
      expect(body(res)).toMatchObject({
        success: true,
        message: 'Unidad actualizada',
      });
    });

    it('answers 400 for an unknown tipo', async () => {
      const res = await request(app.getHttpServer())
        .patch(`/unidades/${ID}`)
        .set(auth())
        .send({ tipo: 'suite' });

      expect(res.status).toBe(400);
      expect(service.actualizarUnidad).not.toHaveBeenCalled();
    });

    it('accepts an empty body and changes nothing', async () => {
      service.actualizarUnidad.mockResolvedValue({ _id: ID });

      const res = await request(app.getHttpServer())
        .patch(`/unidades/${ID}`)
        .set(auth())
        .send({});

      expect(res.status).toBe(200);
      expect(service.actualizarUnidad).toHaveBeenCalledWith(ID, {});
    });

    it('answers 400 for an invalid id', async () => {
      const res = await request(app.getHttpServer())
        .patch('/unidades/123')
        .set(auth())
        .send({ activa: true });

      expect(res.status).toBe(400);
      expect(service.actualizarUnidad).not.toHaveBeenCalled();
    });

    it('relays the 404 and the 409', async () => {
      service.actualizarUnidad
        .mockRejectedValueOnce(new NotFoundException('Unidad no encontrada'))
        .mockRejectedValueOnce(
          new ConflictException('Ya existe Apartamento 2A en esta sede'),
        );

      const notFound = await request(app.getHttpServer())
        .patch(`/unidades/${ID}`)
        .set(auth())
        .send({ activa: true });
      const conflict = await request(app.getHttpServer())
        .patch(`/unidades/${ID}`)
        .set(auth())
        .send({ identificador: '2a' });

      expect(notFound.status).toBe(404);
      expect(body(notFound).message).toBe('Unidad no encontrada');
      expect(conflict.status).toBe(409);
      expect(body(conflict).message).toBe(
        'Ya existe Apartamento 2A en esta sede',
      );
    });
  });

  describe('GET /sedes/opciones (public, SPEC 05)', () => {
    it('answers without a token with the active sedes', async () => {
      const opciones = [{ _id: 's1', nombre: 'Hostal Mayelewoo' }];
      service.opciones.mockResolvedValue(opciones);

      const res = await request(app.getHttpServer()).get('/sedes/opciones');

      expect(res.status).toBe(200);
      expect(body(res)).toEqual({
        success: true,
        message: 'Sedes obtenidas',
        data: opciones,
      });
    });

    it('GET /sedes still requires a token', async () => {
      const res = await request(app.getHttpServer()).get('/sedes');
      expect(res.status).toBe(401);
      expect(service.listar).not.toHaveBeenCalled();
    });
  });
});
