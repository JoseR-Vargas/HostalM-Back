import {
  BadRequestException,
  ConflictException,
  INestApplication,
  NotFoundException,
} from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types';
import { CARGA, cargasApp } from '../test-utils/cargas-app-spec';
import { VouchersController } from './vouchers.controller';
import { VouchersService } from './vouchers.service';

describe('VouchersController (SPEC 08)', () => {
  let app: INestApplication<App>;
  let tenant: string;
  let admin: string;
  const vouchers = {
    createWithImages: jest.fn(),
    findAll: jest.fn(),
    findByDni: jest.fn(),
    findByHabitacion: jest.fn(),
    findImage: jest.fn(),
  };
  const inquilinos = { estadiaParaCargar: jest.fn() };

  beforeAll(async () => {
    ({ app, tenant, admin } = await cargasApp(
      VouchersController,
      [{ provide: VouchersService, useValue: vouchers }],
      inquilinos,
    ));
  });
  afterAll(() => app.close());
  beforeEach(() => {
    jest.resetAllMocks();
    vouchers.createWithImages.mockResolvedValue({ _id: 'v1' });
    inquilinos.estadiaParaCargar.mockResolvedValue(CARGA);
  });

  /** A multipart upload with someone else's identity in the body. */
  const upload = (token?: string, extra: Record<string, string> = {}) => {
    const req = request(app.getHttpServer()).post('/vouchers');
    if (token) req.set('Authorization', token);
    req
      .field('nombre', 'Otra')
      .field('apellido', 'Persona')
      .field('dni', '99999999')
      .field('email', 'otra@x.com')
      .field('hab', '9')
      .field('ref4', '1234')
      .field('monto', '15000,50');
    for (const [key, value] of Object.entries(extra)) req.field(key, value);
    return req;
  };

  it('answers 401 without a token and uploads nothing', async () => {
    const res = await upload();
    expect(res.status).toBe(401);
    expect(vouchers.createWithImages).not.toHaveBeenCalled();
  });

  it('a tenant uploads with the identity, stay and unit of its own stay; the body identity is ignored', async () => {
    const res = await upload(tenant);

    expect(res.status).toBe(201);
    expect(inquilinos.estadiaParaCargar).toHaveBeenCalledWith(
      expect.objectContaining({ sub: 'cuenta-1', role: 'inquilino' }),
      undefined,
    );
    expect(vouchers.createWithImages).toHaveBeenCalledWith(
      expect.objectContaining({
        nombre: 'Jennifer',
        apellido: 'Martínez',
        dni: '12.345.678',
        email: 'jennifer@example.com',
        hab: '4',
        ref4: '1234',
        monto: 15000.5,
        inquilino: CARGA.inquilino,
        unidad: CARGA.unidad,
      }),
      [],
    );
  });

  it('SPEC 26: uploads without ref4 and stores none', async () => {
    const res = await request(app.getHttpServer())
      .post('/vouchers')
      .set('Authorization', tenant)
      .field('monto', '15000,50');

    expect(res.status).toBe(201);
    const [dto] = vouchers.createWithImages.mock.calls[0] as [
      Record<string, unknown>,
    ];
    expect(dto).toMatchObject({ monto: 15000.5, hab: '4' });
    expect(dto).not.toHaveProperty('ref4');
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
    [new BadRequestException('Elegí el inquilino'), 400],
    [new NotFoundException('Inquilino no encontrado'), 404],
  ])('relays %s without uploading', async (error, status) => {
    inquilinos.estadiaParaCargar.mockRejectedValue(error);

    const res = await upload(tenant);

    expect(res.status).toBe(status);
    expect((res.body as { message: string }).message).toBe(error.message);
    expect(vouchers.createWithImages).not.toHaveBeenCalled();
  });

  it.each([
    ['get', '/vouchers'],
    ['get', '/vouchers/dni/123'],
    ['get', '/vouchers/habitacion/4'],
    ['get', '/vouchers/v1/image/foto.jpg'],
  ] as const)(
    '%s %s: 401 without a token, 403 for a tenant',
    async (method, url) => {
      const anonymous = await request(app.getHttpServer())[method](url);
      const asTenant = await request(app.getHttpServer())
        [method](url)
        .set('Authorization', tenant);

      expect(anonymous.status).toBe(401);
      expect(asTenant.status).toBe(403);
      expect(vouchers.findAll).not.toHaveBeenCalled();
      expect(vouchers.findImage).not.toHaveBeenCalled();
    },
  );

  it('an admin gets a voucher image, never stored by any cache', async () => {
    vouchers.findImage.mockResolvedValue({
      type: 'buffer',
      mimeType: 'image/jpeg',
      size: 4,
      data: Buffer.from('jpeg'),
    });

    const res = await request(app.getHttpServer())
      .get('/vouchers/v1/image/foto.jpg')
      .set('Authorization', admin);

    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('private, no-store');
  });

  it('GET /vouchers still lists for an admin', async () => {
    vouchers.findAll.mockResolvedValue([{ _id: 'v1' }]);

    const res = await request(app.getHttpServer())
      .get('/vouchers')
      .set('Authorization', admin);

    expect(res.status).toBe(200);
    expect(res.body).toMatchObject({ success: true, total: 1 });
  });
});
