import {
  BadRequestException,
  ConflictException,
  INestApplication,
  NotFoundException,
} from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { CARGA, cargasApp } from '../test-utils/cargas-app-spec';
import { CalculosMedidorController } from './calculos-medidor.controller';
import { CalculosMedidorService } from './calculos-medidor.service';

describe('CalculosMedidorController (SPEC 08, SPEC 17)', () => {
  let app: INestApplication<App>;
  let tenant: string;
  let admin: string;
  const calculos = {
    registrar: jest.fn(),
    anteriorDeEstadia: jest.fn(),
    findOne: jest.fn(),
    getFotoAnteriorResource: jest.fn(),
    getFotoActualResource: jest.fn(),
  };
  const inquilinos = { estadiaParaCargar: jest.fn() };

  beforeAll(async () => {
    ({ app, tenant, admin } = await cargasApp(
      CalculosMedidorController,
      [{ provide: CalculosMedidorService, useValue: calculos }],
      inquilinos,
    ));
  });
  afterAll(() => app.close());
  beforeEach(() => {
    jest.resetAllMocks();
    calculos.registrar.mockResolvedValue({ _id: 'c1' });
    inquilinos.estadiaParaCargar.mockResolvedValue(CARGA);
  });

  const LECTURAS = {
    medicionAnterior: '100',
    medicionActual: '150',
    consumoCalculado: '50',
    montoTotal: '12500',
    precioKWH: '250',
  };

  /** A multipart upload with someone else's identity in the body. */
  const upload = (token?: string, extra: Record<string, string> = {}) => {
    const req = request(app.getHttpServer()).post('/calculos-medidor');
    if (token) req.set('Authorization', token);
    const fields = {
      nombre: 'Otra',
      apellido: 'Persona',
      dni: '99999999',
      habitacion: '9',
      ...LECTURAS,
      ...extra,
    };
    for (const [key, value] of Object.entries(fields)) req.field(key, value);
    return req;
  };

  it('answers 401 without a token and uploads nothing', async () => {
    const res = await upload();
    expect(res.status).toBe(401);
    expect(calculos.registrar).not.toHaveBeenCalled();
  });

  it('a tenant uploads with the identity, stay and unit of its own stay; the body identity is ignored', async () => {
    const res = await upload(tenant);

    expect(res.status).toBe(201);
    expect(inquilinos.estadiaParaCargar).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'cuenta-1', role: 'inquilino' }),
      undefined,
    );
    // The stay, the readings as sent and the photos go to the chain (SPEC 17), which decides the rest.
    expect(calculos.registrar).toHaveBeenCalledWith(
      CARGA,
      expect.objectContaining({
        medicionAnterior: '100',
        medicionActual: '150',
      }),
      { fotoAnterior: undefined, fotoActual: undefined },
    );
  });

  it('identity fields are no longer required in the body', async () => {
    const res = await request(app.getHttpServer())
      .post('/calculos-medidor')
      .set('Authorization', tenant)
      .send(LECTURAS);

    expect(res.status).toBe(201);
  });

  it('an admin uploads for the stay given in inquilinoId', async () => {
    const res = await upload(admin, { inquilinoId: 'estadia-1' });

    expect(res.status).toBe(201);
    expect(inquilinos.estadiaParaCargar).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'admin-1', role: 'admin' }),
      'estadia-1',
    );
  });

  it.each([
    [new ConflictException('Necesitás una unidad asignada para cargar'), 409],
    [new ConflictException('La estadía ya terminó'), 409],
    [new BadRequestException('Elegí el inquilino'), 400],
    [new NotFoundException('Inquilino no encontrado'), 404],
  ])('relays %s (not a 500) without uploading', async (error, status) => {
    inquilinos.estadiaParaCargar.mockRejectedValue(error);

    const res = await upload(admin, { inquilinoId: 'estadia-1' });

    expect(res.status).toBe(status);
    expect((res.body as { message: string }).message).toBe(error.message);
    expect(calculos.registrar).not.toHaveBeenCalled();
  });

  it.each([
    [new BadRequestException('Ingresá la medición inicial'), 400],
    [
      new BadRequestException(
        'La medición actual no puede ser menor que la anterior (2.45)',
      ),
      400,
    ],
    [new ConflictException('Ya cargaste la medición de este mes'), 409],
  ])('relays the chain error %s', async (error, status) => {
    calculos.registrar.mockRejectedValue(error);

    const res = await upload(tenant);

    expect(res.status).toBe(status);
    expect((res.body as { message: string }).message).toBe(error.message);
  });

  describe('GET /calculos-medidor/anterior (SPEC 17)', () => {
    const ANTERIOR = {
      inicial: false,
      medicionAnterior: 2.45,
      origen: 'previa',
      fecha: '2026-12-20T14:03:00.000Z',
      medicionPrevia: 'm1',
      yaCargoEsteMes: false,
    };

    it('answers the anterior of the tenant’s own stay, without internal ids', async () => {
      calculos.anteriorDeEstadia.mockResolvedValue(ANTERIOR);
      const res = await request(app.getHttpServer())
        .get('/calculos-medidor/anterior?inquilinoId=otra')
        .set('Authorization', tenant);

      expect(res.status).toBe(200);
      expect(res.body).toEqual({
        success: true,
        data: {
          inicial: false,
          medicionAnterior: 2.45,
          origen: 'previa',
          fecha: '2026-12-20T14:03:00.000Z',
          yaCargoEsteMes: false,
        },
      });
      expect(inquilinos.estadiaParaCargar).toHaveBeenCalledWith(
        expect.objectContaining({ role: 'inquilino' }),
        'otra',
      );
      expect(calculos.anteriorDeEstadia).toHaveBeenCalledWith(CARGA);
      expect(calculos.findOne).not.toHaveBeenCalled();
    });

    it('an admin asks for the stay in inquilinoId', async () => {
      calculos.anteriorDeEstadia.mockResolvedValue(ANTERIOR);
      const res = await request(app.getHttpServer())
        .get('/calculos-medidor/anterior?inquilinoId=estadia-1')
        .set('Authorization', admin);

      expect(res.status).toBe(200);
      expect(inquilinos.estadiaParaCargar).toHaveBeenCalledWith(
        expect.objectContaining({ role: 'admin' }),
        'estadia-1',
      );
    });

    it('answers 401 without a token and relays the stay errors', async () => {
      expect(
        (await request(app.getHttpServer()).get('/calculos-medidor/anterior'))
          .status,
      ).toBe(401);

      inquilinos.estadiaParaCargar.mockRejectedValue(
        new BadRequestException('Elegí el inquilino'),
      );
      const res = await request(app.getHttpServer())
        .get('/calculos-medidor/anterior')
        .set('Authorization', admin);
      expect(res.status).toBe(400);
      expect((res.body as { message: string }).message).toBe(
        'Elegí el inquilino',
      );
    });
  });

  it.each([
    ['/calculos-medidor/c1/foto-anterior'],
    ['/calculos-medidor/c1/foto-actual'],
  ])('GET %s: 401 without a token, 403 for a tenant', async (url) => {
    const anonymous = await request(app.getHttpServer()).get(url);
    const asTenant = await request(app.getHttpServer())
      .get(url)
      .set('Authorization', tenant);

    expect(anonymous.status).toBe(401);
    expect(asTenant.status).toBe(403);
    expect(calculos.getFotoAnteriorResource).not.toHaveBeenCalled();
    expect(calculos.getFotoActualResource).not.toHaveBeenCalled();
  });

  it('an admin gets the photo, never stored by any cache', async () => {
    calculos.getFotoActualResource.mockResolvedValue({
      type: 'buffer',
      mimeType: 'image/jpeg',
      data: Buffer.from('jpeg'),
    });

    const res = await request(app.getHttpServer())
      .get('/calculos-medidor/c1/foto-actual')
      .set('Authorization', admin);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
  });
});
