import { INestApplication } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { UPLOADS_ROOT, UploadsController } from './uploads.controller';

const SECRET = 'test-secret';

describe('UploadsController (legacy files, admin only)', () => {
  let app: INestApplication<App>;
  let admin: string;
  let tenant: string;
  let base: string;

  beforeAll(async () => {
    base = mkdtempSync(join(tmpdir(), 'uploads-spec-'));
    const root = join(base, 'uploads');
    mkdirSync(join(root, 'vouchers'), { recursive: true });
    mkdirSync(join(root, 'contadores'), { recursive: true });
    writeFileSync(join(root, 'vouchers', 'pago.jpeg'), 'voucher-bytes');
    writeFileSync(join(root, 'contadores', 'luz.png'), 'contador-bytes');
    // A file next to the uploads folder that must never be reachable.
    writeFileSync(join(base, 'secreto.txt'), 'TOP-SECRET-CONTENT');
    // A link inside the folder that points outside it.
    symlinkSync(join(base, 'secreto.txt'), join(root, 'vouchers', 'link.jpeg'));

    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          load: [() => ({ JWT_SECRET: SECRET })],
        }),
        JwtModule.register({ secret: SECRET }),
      ],
      controllers: [UploadsController],
      providers: [JwtAuthGuard, { provide: UPLOADS_ROOT, useValue: root }],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter());
    await app.init();
    const jwt = moduleRef.get(JwtService);
    admin = `Bearer ${jwt.sign({ sub: 'a1', role: 'admin' })}`;
    tenant = `Bearer ${jwt.sign({ sub: 'u1', role: 'inquilino' })}`;
  });

  afterAll(async () => {
    await app.close();
    rmSync(base, { recursive: true, force: true });
  });

  const get = (url: string, auth?: string) => {
    const req = request(app.getHttpServer()).get(url);
    return auth ? req.set('Authorization', auth) : req;
  };

  it('answers 401 without a token and 403 to a tenant', async () => {
    expect((await get('/uploads/vouchers/pago.jpeg')).status).toBe(401);
    expect((await get('/uploads/vouchers/pago.jpeg', tenant)).status).toBe(403);
  });

  it('serves a legacy voucher and meter file to the admin, never stored by any cache', async () => {
    const voucher = await get('/uploads/vouchers/pago.jpeg', admin).buffer(
      true,
    );
    expect(voucher.status).toBe(200);
    expect(voucher.headers['content-type']).toBe('image/jpeg');
    expect(voucher.headers['cache-control']).toBe('private, no-store');
    expect(Buffer.from(voucher.body as Buffer).toString()).toBe(
      'voucher-bytes',
    );

    const contador = await get('/uploads/contadores/luz.png', admin);
    expect(contador.status).toBe(200);
    expect(contador.headers['content-type']).toBe('image/png');
  });

  it.each([
    '/uploads/vouchers/falta.jpeg',
    '/uploads/otra/pago.jpeg',
    '/uploads/vouchers/..%2Fsecreto.txt',
    '/uploads/vouchers/..%2F..%2Fsecreto.txt',
    '/uploads/..%2Fsecreto.txt/x',
    '/uploads/vouchers/.hidden',
    '/uploads/vouchers/link.jpeg',
  ])('answers 404 for %s', async (url) => {
    const res = await get(url, admin);
    expect(res.status).toBe(404);
    expect(res.text).not.toContain('TOP-SECRET-CONTENT');
  });
});
