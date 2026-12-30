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
    listar: jest.fn(),
    crearEnSede: jest.fn(),
    resetearPassword: jest.fn(),
    borrar: jest.fn(),
    subirContrato: jest.fn(),
    contratoDeEstadia: jest.fn(),
    borrarContratoDeEstadia: jest.fn(),
    corregirLecturaAnterior: jest.fn(),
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
    ['get', '/inquilinos'],
    ['post', '/inquilinos'],
    ['post', `/inquilinos/${ID}/reset-password`],
    ['delete', `/inquilinos/${ID}`],
    ['put', `/inquilinos/${ID}/contrato`],
    ['get', `/inquilinos/${ID}/contrato`],
    ['delete', `/inquilinos/${ID}/contrato`],
    ['patch', `/inquilinos/${ID}/lectura-anterior`],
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

    it.each([['2027-12-01'], [null]])(
      'passes the contract expiry %j to the service (SPEC 17)',
      async (fechaVencimientoContrato) => {
        service.actualizar.mockResolvedValue({ _id: ID });

        const res = await request(app.getHttpServer())
          .patch(`/inquilinos/${ID}`)
          .set(auth())
          .send({ fechaVencimientoContrato });

        expect(res.status).toBe(200);
        expect(service.actualizar).toHaveBeenCalledWith(ID, {
          fechaVencimientoContrato,
        });
      },
    );

    it.each([['01/12/2027'], ['2027-02-30'], [''], [20271201]])(
      'answers 400 for the contract expiry %j (SPEC 17)',
      async (fechaVencimientoContrato) => {
        const res = await request(app.getHttpServer())
          .patch(`/inquilinos/${ID}`)
          .set(auth())
          .send({ fechaVencimientoContrato });

        expect(res.status).toBe(400);
        expect(service.actualizar).not.toHaveBeenCalled();
      },
    );

    it('relays the 400 for an expiry not later than the registration date (SPEC 17)', async () => {
      const message =
        'El vencimiento del contrato debe ser posterior a la fecha de registro';
      service.actualizar.mockRejectedValue(new BadRequestException(message));

      const res = await request(app.getHttpServer())
        .patch(`/inquilinos/${ID}`)
        .set(auth())
        .send({ fechaVencimientoContrato: '2026-01-01' });

      expect(res.status).toBe(400);
      expect(body(res).message).toBe(message);
    });
  });

  describe('contract endpoints (SPEC 17)', () => {
    const ruta = `/inquilinos/${ID}/contrato`;
    const PDF = Buffer.from('%PDF-1.4\n%contrato de prueba\n');
    const SUBIDO_EN = '2026-12-23T10:00:00.000Z';

    describe('PUT /inquilinos/:id/contrato', () => {
      it('stores the PDF and answers 200 with size and date', async () => {
        service.subirContrato.mockResolvedValue({
          tamano: PDF.length,
          subidoEn: new Date(SUBIDO_EN),
        });

        const res = await request(app.getHttpServer())
          .put(ruta)
          .set(auth())
          .attach('contrato', PDF, {
            filename: 'contrato.pdf',
            contentType: 'application/pdf',
          });

        expect(res.status).toBe(200);
        expect(service.subirContrato).toHaveBeenCalledWith(ID, PDF);
        expect(body(res)).toMatchObject({
          success: true,
          data: { contrato: { tamano: PDF.length, subidoEn: SUBIDO_EN } },
        });
      });

      it('answers 400 Falta el archivo del contrato without a file', async () => {
        const res = await request(app.getHttpServer())
          .put(ruta)
          .set(auth())
          .field('otro', 'x');

        expect(res.status).toBe(400);
        expect(body(res).message).toBe('Falta el archivo del contrato');
        expect(service.subirContrato).not.toHaveBeenCalled();
      });

      it.each([
        ['a non-PDF type', Buffer.from('%PDF-1.4'), 'image/png'],
        [
          'a PDF type without the %PDF- signature',
          Buffer.from('hola'),
          'application/pdf',
        ],
      ])(
        'answers 400 El contrato debe ser un PDF for %s',
        async (_caso, archivo, contentType) => {
          const res = await request(app.getHttpServer())
            .put(ruta)
            .set(auth())
            .attach('contrato', archivo, {
              filename: 'contrato.pdf',
              contentType,
            });

          expect(res.status).toBe(400);
          expect(body(res).message).toBe('El contrato debe ser un PDF');
          expect(service.subirContrato).not.toHaveBeenCalled();
        },
      );

      it('answers 413 El contrato no puede superar los 10 MB above 10 MB', async () => {
        const grande = Buffer.concat([
          Buffer.from('%PDF-'),
          Buffer.alloc(10 * 1024 * 1024),
        ]);

        const res = await request(app.getHttpServer())
          .put(ruta)
          .set(auth())
          .attach('contrato', grande, {
            filename: 'contrato.pdf',
            contentType: 'application/pdf',
          });

        expect(res.status).toBe(413);
        expect(body(res)).toMatchObject({
          success: false,
          message: 'El contrato no puede superar los 10 MB',
        });
        expect(service.subirContrato).not.toHaveBeenCalled();
      });

      it('accepts exactly 10 MB', async () => {
        service.subirContrato.mockResolvedValue({
          tamano: 1,
          subidoEn: new Date(),
        });
        const justo = Buffer.concat([
          Buffer.from('%PDF-'),
          Buffer.alloc(10 * 1024 * 1024 - 5),
        ]);

        const res = await request(app.getHttpServer())
          .put(ruta)
          .set(auth())
          .attach('contrato', justo, {
            filename: 'contrato.pdf',
            contentType: 'application/pdf',
          });

        expect(res.status).toBe(200);
      });

      it('relays 404 and 409 for an unknown or closed stay', async () => {
        service.subirContrato
          .mockRejectedValueOnce(
            new NotFoundException('Inquilino no encontrado'),
          )
          .mockRejectedValueOnce(
            new ConflictException('La estadía ya terminó'),
          );
        const subir = () =>
          request(app.getHttpServer())
            .put(ruta)
            .set(auth())
            .attach('contrato', PDF, {
              filename: 'contrato.pdf',
              contentType: 'application/pdf',
            });

        expect((await subir()).status).toBe(404);
        expect((await subir()).status).toBe(409);
      });

      it('answers 400 for an invalid id', async () => {
        const res = await request(app.getHttpServer())
          .put('/inquilinos/nope/contrato')
          .set(auth())
          .attach('contrato', PDF, {
            filename: 'contrato.pdf',
            contentType: 'application/pdf',
          });

        expect(res.status).toBe(400);
        expect(service.subirContrato).not.toHaveBeenCalled();
      });
    });

    describe('GET /inquilinos/:id/contrato', () => {
      it('sends the PDF inline, with its file name and no-store', async () => {
        service.contratoDeEstadia.mockResolvedValue({
          pdf: PDF,
          nombre: 'contrato-12345678.pdf',
        });

        const res = await request(app.getHttpServer())
          .get(ruta)
          .set(auth())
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
        expect(res.body).toEqual(PDF);
        expect(service.contratoDeEstadia).toHaveBeenCalledWith(ID);
      });

      it('relays 404 Todavía no hay contrato cargado', async () => {
        service.contratoDeEstadia.mockRejectedValue(
          new NotFoundException('Todavía no hay contrato cargado'),
        );

        const res = await request(app.getHttpServer()).get(ruta).set(auth());

        expect(res.status).toBe(404);
        expect(body(res).message).toBe('Todavía no hay contrato cargado');
      });
    });

    describe('DELETE /inquilinos/:id/contrato', () => {
      it('deletes the contract and answers 200 with success', async () => {
        service.borrarContratoDeEstadia.mockResolvedValue(undefined);

        const res = await request(app.getHttpServer()).delete(ruta).set(auth());

        expect(res.status).toBe(200);
        expect(body(res).success).toBe(true);
        expect(service.borrarContratoDeEstadia).toHaveBeenCalledWith(ID);
        expect(service.borrar).not.toHaveBeenCalled();
      });

      it('relays 404 Todavía no hay contrato cargado', async () => {
        service.borrarContratoDeEstadia.mockRejectedValue(
          new NotFoundException('Todavía no hay contrato cargado'),
        );

        const res = await request(app.getHttpServer()).delete(ruta).set(auth());

        expect(res.status).toBe(404);
        expect(body(res).message).toBe('Todavía no hay contrato cargado');
      });
    });
  });

  describe('PATCH /inquilinos/:id/lectura-anterior (SPEC 17)', () => {
    it('passes the value and reason to the service and answers 200', async () => {
      const lecturaCorregida = {
        valor: 2.45,
        motivo: 'Lectura mal cargada',
        fecha: '2026-12-22T10:00:00.000Z',
      };
      service.corregirLecturaAnterior.mockResolvedValue({ lecturaCorregida });

      const res = await request(app.getHttpServer())
        .patch(`/inquilinos/${ID}/lectura-anterior`)
        .set(auth())
        .send({ valor: 2.45, motivo: 'Lectura mal cargada' });

      expect(res.status).toBe(200);
      expect(service.corregirLecturaAnterior).toHaveBeenCalledWith(ID, {
        valor: 2.45,
        motivo: 'Lectura mal cargada',
      });
      expect(body(res)).toEqual({
        success: true,
        message: 'Lectura anterior corregida',
        data: { lecturaCorregida },
      });
    });

    it('keeps the raw types so the service gives the spec messages', async () => {
      service.corregirLecturaAnterior.mockRejectedValue(
        new BadRequestException('Ingresá una lectura válida'),
      );

      const res = await request(app.getHttpServer())
        .patch(`/inquilinos/${ID}/lectura-anterior`)
        .set(auth())
        .send({ valor: '2.45', motivo: 'Motivo' });

      expect(res.status).toBe(400);
      expect(body(res).message).toBe('Ingresá una lectura válida');
      expect(service.corregirLecturaAnterior).toHaveBeenCalledWith(ID, {
        valor: '2.45',
        motivo: 'Motivo',
      });
    });

    it('answers 403 to a tenant token', async () => {
      const tenant = app
        .get(JwtService)
        .sign({ sub: 'cuenta-1', role: 'inquilino' });
      const res = await request(app.getHttpServer())
        .patch(`/inquilinos/${ID}/lectura-anterior`)
        .set({ Authorization: `Bearer ${tenant}` })
        .send({ valor: 1, motivo: 'Motivo' });

      expect(res.status).toBe(403);
      expect(service.corregirLecturaAnterior).not.toHaveBeenCalled();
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

  describe('DELETE /inquilinos/:id (SPEC 06)', () => {
    it('deletes the tenant and answers 200 with the counts', async () => {
      service.borrar.mockResolvedValue({
        estadiasBorradas: 2,
        cuentaBorrada: true,
      });

      const res = await request(app.getHttpServer())
        .delete(`/inquilinos/${ID}`)
        .set(auth());

      expect(res.status).toBe(200);
      expect(body(res)).toEqual({
        success: true,
        message: 'Inquilino borrado',
        data: { estadiasBorradas: 2, cuentaBorrada: true },
      });
      expect(service.borrar).toHaveBeenCalledWith(ID);
    });

    it('answers 400 for an invalid id without deleting', async () => {
      const res = await request(app.getHttpServer())
        .delete('/inquilinos/no-es-un-id')
        .set(auth());

      expect(res.status).toBe(400);
      expect(service.borrar).not.toHaveBeenCalled();
    });

    it('relays 404 and 409', async () => {
      service.borrar
        .mockRejectedValueOnce(new NotFoundException('Inquilino no encontrado'))
        .mockRejectedValueOnce(new ConflictException('La estadía ya terminó'));

      const notFound = await request(app.getHttpServer())
        .delete(`/inquilinos/${ID}`)
        .set(auth());
      const ended = await request(app.getHttpServer())
        .delete(`/inquilinos/${ID}`)
        .set(auth());

      expect(notFound.status).toBe(404);
      expect(body(notFound).message).toBe('Inquilino no encontrado');
      expect(ended.status).toBe(409);
      expect(body(ended).message).toBe('La estadía ya terminó');
    });
  });

  describe('SPEC 05 endpoints', () => {
    const SEDE_ID = '64b7f0c2a1b2c3d4e5f60719';

    it('GET /inquilinos lists every current tenant', async () => {
      service.listar.mockResolvedValue([{ _id: 'i1' }]);
      const res = await request(app.getHttpServer())
        .get('/inquilinos')
        .set(auth());
      expect(res.status).toBe(200);
      expect(body(res)).toEqual({
        success: true,
        message: 'Inquilinos obtenidos',
        data: [{ _id: 'i1' }],
      });
      expect(service.listar).toHaveBeenCalledWith(undefined);
    });

    it('GET /inquilinos?estado=pendiente filters, an unknown state answers 400', async () => {
      service.listar.mockResolvedValue([]);
      await request(app.getHttpServer())
        .get('/inquilinos?estado=pendiente')
        .set(auth())
        .expect(200);
      expect(service.listar).toHaveBeenCalledWith('pendiente');

      const res = await request(app.getHttpServer())
        .get('/inquilinos?estado=otro')
        .set(auth());
      expect(res.status).toBe(400);
    });

    it('POST /inquilinos creates the tenant in the sede (201)', async () => {
      service.crearEnSede.mockResolvedValue({ _id: 'i1' });
      const res = await request(app.getHttpServer())
        .post('/inquilinos')
        .set(auth())
        .send({ ...DATOS, sedeId: SEDE_ID, fechaEntrada: '2026-12-01' });
      expect(res.status).toBe(201);
      expect(body(res)).toMatchObject({
        success: true,
        message: 'Inquilino cargado',
        data: { _id: 'i1' },
      });
      expect(service.crearEnSede).toHaveBeenCalledWith(
        expect.objectContaining({
          sedeId: SEDE_ID,
          fechaEntrada: '2026-12-01',
        }),
      );
    });

    it.each([
      ['without sedeId', { ...DATOS }],
      [
        'with an invalid unidadId',
        { ...DATOS, sedeId: SEDE_ID, unidadId: 'x' },
      ],
      ['with unidadId null', { ...DATOS, sedeId: SEDE_ID, unidadId: null }],
    ])('POST /inquilinos answers 400 %s', async (_case, payload) => {
      const res = await request(app.getHttpServer())
        .post('/inquilinos')
        .set(auth())
        .send(payload);
      expect(res.status).toBe(400);
      expect(service.crearEnSede).not.toHaveBeenCalled();
    });

    it('PATCH /inquilinos/:id passes unidadId and rejects null', async () => {
      service.actualizar.mockResolvedValue({ _id: ID });
      await request(app.getHttpServer())
        .patch(`/inquilinos/${ID}`)
        .set(auth())
        .send({ unidadId: SEDE_ID })
        .expect(200);
      expect(service.actualizar).toHaveBeenCalledWith(ID, {
        unidadId: SEDE_ID,
      });

      const res = await request(app.getHttpServer())
        .patch(`/inquilinos/${ID}`)
        .set(auth())
        .send({ sedeId: null });
      expect(res.status).toBe(400);
    });

    it('PATCH answers 409 La unidad ya tiene un inquilino from the service', async () => {
      service.actualizar.mockRejectedValue(
        new ConflictException('La unidad ya tiene un inquilino'),
      );
      const res = await request(app.getHttpServer())
        .patch(`/inquilinos/${ID}`)
        .set(auth())
        .send({ unidadId: SEDE_ID });
      expect(res.status).toBe(409);
      expect(body(res).message).toBe('La unidad ya tiene un inquilino');
    });

    it('POST /inquilinos/:id/reset-password returns the temporary password (200)', async () => {
      service.resetearPassword.mockResolvedValue({
        passwordTemporal: 'Abc234defg',
      });
      const res = await request(app.getHttpServer())
        .post(`/inquilinos/${ID}/reset-password`)
        .set(auth());
      expect(res.status).toBe(200);
      expect(body(res)).toEqual({
        success: true,
        message: 'Contraseña reseteada',
        data: { passwordTemporal: 'Abc234defg' },
      });
    });

    it('reset-password answers 404 El inquilino no tiene cuenta', async () => {
      service.resetearPassword.mockRejectedValue(
        new NotFoundException('El inquilino no tiene cuenta'),
      );
      const res = await request(app.getHttpServer())
        .post(`/inquilinos/${ID}/reset-password`)
        .set(auth());
      expect(res.status).toBe(404);
      expect(body(res).message).toBe('El inquilino no tiene cuenta');
    });
  });
});
