import {
  BadGatewayException,
  INestApplication,
  ServiceUnavailableException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { Inquilino } from '../inquilinos/schemas/inquilino.schema';
import { ComprobantesController } from './comprobantes.controller';
import { ComprobantesEnviadosService } from './comprobantes-enviados.service';
import { borrarComprobante, guardarComprobante } from './comprobantes.storage';
import { MailService } from './mail.service';
import { ComprobanteEnviado } from './schemas/comprobante-enviado.schema';

jest.mock('./comprobantes.storage', () => ({
  guardarComprobante: jest.fn(),
  borrarComprobante: jest.fn(),
  leerComprobante: jest.fn(),
}));
const guardarMock = jest.mocked(guardarComprobante);
const borrarMock = jest.mocked(borrarComprobante);
const SECRET = 's';
const ESTADIA = new Types.ObjectId();
const FILE = new Types.ObjectId();
const lean = (v: unknown) => ({ lean: () => Promise.resolve(v) });

describe('POST /comprobantes/enviar with the real ComprobantesEnviadosService (SPEC 19)', () => {
  let app: INestApplication<App>;
  let token: string;
  const mail = { sendReceipt: jest.fn() };
  const inquilinoModel = { findById: jest.fn(), db: { n: 1 } };
  const comprobanteModel = {
    create: jest.fn<Promise<unknown>, [Record<string, unknown>]>(),
  };
  const data = (res: request.Response) =>
    (res.body as { data: { id: string; guardado: boolean } }).data;
  beforeAll(async () => {
    const m = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          ignoreEnvFile: true,
          load: [() => ({ JWT_SECRET: SECRET })],
        }),
        JwtModule.register({ secret: SECRET }),
      ],
      controllers: [ComprobantesController],
      providers: [
        JwtAuthGuard,
        ComprobantesEnviadosService,
        { provide: MailService, useValue: mail },
        { provide: getModelToken(Inquilino.name), useValue: inquilinoModel },
        {
          provide: getModelToken(ComprobanteEnviado.name),
          useValue: comprobanteModel,
        },
      ],
    }).compile();
    app = m.createNestApplication();
    app.useGlobalFilters(new AllExceptionsFilter());
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
      }),
    );
    await app.init();
    token = m.get(JwtService).sign({ sub: '1', role: 'admin' });
  });
  afterAll(() => app.close());
  beforeEach(() => {
    jest.resetAllMocks();
    mail.sendReceipt.mockResolvedValue({ id: 'm1' });
    inquilinoModel.findById.mockReturnValue(
      lean({ _id: ESTADIA, fechaSalida: null }),
    );
    guardarMock.mockResolvedValue(FILE as never);
    comprobanteModel.create.mockResolvedValue({});
  });
  const send = (extra: (r: request.Test) => request.Test = (r) => r) =>
    extra(
      request(app.getHttpServer())
        .post('/comprobantes/enviar')
        .set('Authorization', `Bearer ${token}`)
        .field('tipo', 'servicios')
        .field('cliente', 'Ana')
        .field('periodo', 'Dic 2026')
        .field('destinatarios', 'a@x.com'),
    ).attach('file', Buffer.from('%PDF-1.4'), {
      filename: 'r.pdf',
      contentType: 'application/pdf',
    });

  it.each<[string, (r: request.Test) => request.Test]>([
    ['absent', (r) => r],
    ['empty', (r) => r.field('inquilinoId', '')],
    [
      'array',
      (r) =>
        r
          .field('inquilinoId', ESTADIA.toString())
          .field('inquilinoId', ESTADIA.toString()),
    ],
    ['number-like', (r) => r.field('inquilinoId', '123')],
    ['nested object', (r) => r.field('inquilinoId[a]', ESTADIA.toString())],
    ['12-char', (r) => r.field('inquilinoId', 'abcdefghijkl')],
  ])(
    'inquilinoId %s -> 201 guardado false, nothing stored',
    async (_n, extra) => {
      const res = await send(extra);
      expect(res.status).toBe(201);
      expect(data(res)).toEqual({ id: 'm1', guardado: false });
      expect(guardarMock).not.toHaveBeenCalled();
      expect(comprobanteModel.create).not.toHaveBeenCalled();
    },
  );
  it('valid vigente (with spaces) -> 201 true, record fields', async () => {
    const res = await send((r) =>
      r.field('inquilinoId', ` ${ESTADIA.toString()} `),
    );
    expect(res.status).toBe(201);
    expect(data(res)).toEqual({ id: 'm1', guardado: true });
    expect(guardarMock).toHaveBeenCalledWith(
      inquilinoModel.db,
      expect.any(Buffer),
      { nombreArchivo: 'r.pdf', inquilino: ESTADIA, tipo: 'servicios' },
    );
    const rec = comprobanteModel.create.mock.calls[0][0];
    expect(rec).toMatchObject({
      inquilino: ESTADIA,
      tipo: 'servicios',
      periodo: 'Dic 2026',
      archivoId: FILE,
      nombreArchivo: 'r.pdf',
      messageId: 'm1',
    });
    expect(rec.enviadoEn).toBeInstanceOf(Date);
  });
  it('closed stay -> false', async () => {
    inquilinoModel.findById.mockReturnValue(
      lean({ _id: ESTADIA, fechaSalida: new Date() }),
    );
    const res = await send((r) => r.field('inquilinoId', ESTADIA.toString()));
    expect(data(res).guardado).toBe(false);
    expect(guardarMock).not.toHaveBeenCalled();
  });
  it.each([
    [new BadGatewayException('No se pudo enviar el correo'), 502],
    [new ServiceUnavailableException('x'), 503],
  ])('mail fails -> %p no store', async (err, code) => {
    mail.sendReceipt.mockRejectedValue(err);
    const res = await send((r) => r.field('inquilinoId', ESTADIA.toString()));
    expect(res.status).toBe(code);
    expect(inquilinoModel.findById).not.toHaveBeenCalled();
    expect(guardarMock).not.toHaveBeenCalled();
  });
  it('GridFS upload fails -> 201 false, no record, no cleanup needed', async () => {
    guardarMock.mockRejectedValue(new Error('gridfs down'));
    const res = await send((r) => r.field('inquilinoId', ESTADIA.toString()));
    expect(res.status).toBe(201);
    expect(data(res).guardado).toBe(false);
    expect(comprobanteModel.create).not.toHaveBeenCalled();
    expect(borrarMock).not.toHaveBeenCalled();
  });
  it('record create fails -> 201 false and orphan file deleted; cleanup failure still 201', async () => {
    comprobanteModel.create.mockRejectedValue(new Error('db'));
    let res = await send((r) => r.field('inquilinoId', ESTADIA.toString()));
    expect(res.status).toBe(201);
    expect(data(res).guardado).toBe(false);
    expect(borrarMock).toHaveBeenCalledWith(inquilinoModel.db, FILE);
    borrarMock.mockRejectedValue(new Error('del'));
    res = await send((r) => r.field('inquilinoId', ESTADIA.toString()));
    expect(res.status).toBe(201);
    expect(data(res).guardado).toBe(false);
  });
  it('findById throws -> 201 false', async () => {
    inquilinoModel.findById.mockImplementation(() => {
      throw new Error('db');
    });
    const res = await send((r) => r.field('inquilinoId', ESTADIA.toString()));
    expect(res.status).toBe(201);
    expect(data(res).guardado).toBe(false);
  });
  it('pending stay (no unidad, fechaSalida null) -> saved (spec: vigente = fechaSalida null)', async () => {
    inquilinoModel.findById.mockReturnValue(
      lean({ _id: ESTADIA, unidad: null, fechaSalida: null }),
    );
    const res = await send((r) => r.field('inquilinoId', ESTADIA.toString()));
    expect(data(res).guardado).toBe(true);
  });
  it('unknown extra field still 400 (regression)', async () => {
    const res = await send((r) => r.field('otro', 'x'));
    expect(res.status).toBe(400);
  });
});
