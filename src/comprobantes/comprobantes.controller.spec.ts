import {
  BadGatewayException,
  INestApplication,
  ServiceUnavailableException,
  ValidationPipe,
} from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { ComprobantesController } from './comprobantes.controller';
import { ComprobantesEnviadosService } from './comprobantes-enviados.service';
import { MailService, ReceiptMail } from './mail.service';

const SECRET = 'test-secret';
const URL = '/comprobantes/enviar';
const PDF = Buffer.from('%PDF-1.4 test receipt');
const FILENAME = 'Comprobante_Pago_Ana_Marzo_2026.pdf';

describe('ComprobantesController (POST /comprobantes/enviar)', () => {
  let app: INestApplication<App>;
  let token: string;
  const mailService = {
    sendReceipt: jest.fn<Promise<{ id: string }>, [ReceiptMail]>(),
  };
  const enviados = {
    guardarConLimite: jest.fn<Promise<boolean>, [unknown]>(),
  };
  const sentMail = (): ReceiptMail => mailService.sendReceipt.mock.calls[0][0];
  const bodyOf = (res: request.Response) =>
    res.body as { success: boolean; message: unknown };

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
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
        { provide: MailService, useValue: mailService },
        { provide: ComprobantesEnviadosService, useValue: enviados },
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

    token = moduleRef
      .get(JwtService)
      .sign({ sub: '1', email: 'admin@mayelewoo.com', role: 'admin' });
  });

  afterAll(async () => {
    await app.close();
  });

  beforeEach(() => {
    mailService.sendReceipt.mockReset();
    mailService.sendReceipt.mockResolvedValue({ id: 'email-123' });
    enviados.guardarConLimite.mockReset();
    enviados.guardarConLimite.mockResolvedValue(false);
  });

  const authed = () =>
    request(app.getHttpServer())
      .post(URL)
      .set('Authorization', `Bearer ${token}`);

  const validFields = (
    req: request.Test,
    destinatarios: string[] = ['ana@example.com'],
  ) => {
    let r = req
      .field('tipo', 'pago')
      .field('cliente', 'Ana')
      .field('periodo', 'Marzo 2026');
    for (const d of destinatarios) r = r.field('destinatarios', d);
    return r;
  };

  const withPdf = (req: request.Test) =>
    req.attach('file', PDF, {
      filename: FILENAME,
      contentType: 'application/pdf',
    });

  it('responds 401 without Authorization header and does not send', async () => {
    await withPdf(validFields(request(app.getHttpServer()).post(URL))).expect(
      401,
    );
    expect(mailService.sendReceipt).not.toHaveBeenCalled();
  });

  it.each([
    [
      'signed with another secret',
      () => `Bearer ${new JwtService({ secret: 'other' }).sign({ sub: '1' })}`,
    ],
    [
      'expired',
      () =>
        `Bearer ${new JwtService({ secret: SECRET }).sign({
          sub: '1',
          exp: Math.floor(Date.now() / 1000) - 10,
        })}`,
    ],
    ['sent with a non-Bearer scheme', () => `Token ${token}`],
  ])(
    'responds 401 with a token %s and does not send',
    async (_case, header) => {
      await withPdf(
        validFields(
          request(app.getHttpServer()).post(URL).set('Authorization', header()),
        ),
      ).expect(401);
      expect(mailService.sendReceipt).not.toHaveBeenCalled();
    },
  );

  it('rejects an unauthenticated upload before parsing the file', async () => {
    const big = Buffer.alloc(6 * 1024 * 1024, 1);
    const status = await validFields(request(app.getHttpServer()).post(URL))
      .attach('file', big, {
        filename: FILENAME,
        contentType: 'application/pdf',
      })
      .then((res) => res.status)
      .catch((error: NodeJS.ErrnoException) => error.code);

    // The guard answers 401 (or the socket is reset while the body is still uploading);
    // multer never reaches its 5 MB check, which would answer 400.
    expect([401, 'ECONNRESET', 'EPIPE']).toContain(status);
    expect(mailService.sendReceipt).not.toHaveBeenCalled();
  });

  it('responds 201 and sends the PDF with its original filename', async () => {
    const res = await withPdf(validFields(authed())).expect(201);

    expect(res.body).toEqual({
      success: true,
      message: 'Comprobante enviado',
      data: { id: 'email-123', guardado: false },
    });
    expect(mailService.sendReceipt).toHaveBeenCalledTimes(1);
    const sent = sentMail();
    expect(sent.to).toEqual(['ana@example.com']);
    expect(sent.subject).toBe(
      'Hostal Mayelewoo – Comprobante de pago Marzo 2026 – Ana',
    );
    expect(sent.text).toContain('período Marzo 2026');
    expect(sent.html).toContain('<strong>Marzo 2026</strong>');
    expect(sent.attachment.filename).toBe(FILENAME);
    expect(Buffer.compare(sent.attachment.content, PDF)).toBe(0);
  });

  it('sends to two recipients and uses the services subject', async () => {
    await withPdf(
      authed()
        .field('tipo', 'servicios')
        .field('cliente', 'Luis')
        .field('periodo', 'Abril 2026')
        .field('destinatarios', 'a@example.com')
        .field('destinatarios', 'b@example.com'),
    ).expect(201);

    const sent = sentMail();
    expect(sent.to).toEqual(['a@example.com', 'b@example.com']);
    expect(sent.subject).toBe(
      'Hostal Mayelewoo – Comprobante de servicios Abril 2026 – Luis',
    );
  });

  it('discards duplicated recipients', async () => {
    await withPdf(
      validFields(authed(), ['ana@example.com', ' ANA@example.com ']),
    ).expect(201);
    expect(sentMail().to).toEqual(['ana@example.com']);
  });

  it('removes duplicates before counting the recipients', async () => {
    await withPdf(
      validFields(authed(), [
        'a@example.com',
        'b@example.com',
        ' A@example.com ',
      ]),
    ).expect(201);
    expect(sentMail().to).toEqual(['a@example.com', 'b@example.com']);
  });

  it('responds 400 with 3 recipients and does not send', async () => {
    const res = await withPdf(
      validFields(authed(), [
        'a@example.com',
        'b@example.com',
        'c@example.com',
      ]),
    ).expect(400);

    expect(bodyOf(res).success).toBe(false);
    expect(mailService.sendReceipt).not.toHaveBeenCalled();
  });

  it('responds 400 with an invalid email', async () => {
    await withPdf(validFields(authed(), ['no-es-un-email'])).expect(400);
    expect(mailService.sendReceipt).not.toHaveBeenCalled();
  });

  it('responds 400 without recipients', async () => {
    await withPdf(validFields(authed(), [])).expect(400);
    expect(mailService.sendReceipt).not.toHaveBeenCalled();
  });

  it('responds 400 with an invalid tipo or empty cliente', async () => {
    const res = await withPdf(
      authed()
        .field('tipo', 'otro')
        .field('cliente', '')
        .field('periodo', 'Marzo 2026')
        .field('destinatarios', 'ana@example.com'),
    ).expect(400);
    expect(bodyOf(res).message).toEqual(
      expect.arrayContaining([
        'Tipo debe ser "pago" o "servicios"',
        'Cliente es requerido',
      ]),
    );
    expect(mailService.sendReceipt).not.toHaveBeenCalled();
  });

  it('responds 400 without file', async () => {
    const res = await validFields(authed()).expect(400);
    expect(bodyOf(res).message).toBe('El archivo PDF es obligatorio');
  });

  it('responds 400 when the file is not a PDF', async () => {
    const res = await validFields(authed())
      .attach('file', Buffer.from('hello'), {
        filename: 'nota.txt',
        contentType: 'text/plain',
      })
      .expect(400);

    expect(bodyOf(res).message).toBe('El archivo debe ser un PDF');
    expect(mailService.sendReceipt).not.toHaveBeenCalled();
  });

  it('responds 400 when the PDF is larger than 5 MB', async () => {
    const big = Buffer.alloc(5 * 1024 * 1024 + 1, 1);
    const res = await validFields(authed())
      .attach('file', big, {
        filename: FILENAME,
        contentType: 'application/pdf',
      })
      .expect(400);

    expect(bodyOf(res).message).toBe('El PDF supera el máximo de 5 MB');
    expect(mailService.sendReceipt).not.toHaveBeenCalled();
  });

  it('responds 503 when email sending is not configured', async () => {
    mailService.sendReceipt.mockRejectedValue(
      new ServiceUnavailableException('Envío de correo no configurado'),
    );
    const res = await withPdf(validFields(authed())).expect(503);

    expect(res.body).toMatchObject({
      success: false,
      message: 'Envío de correo no configurado',
    });
  });

  it('responds 502 when the email provider fails', async () => {
    mailService.sendReceipt.mockRejectedValue(
      new BadGatewayException('No se pudo enviar el correo'),
    );
    const res = await withPdf(validFields(authed())).expect(502);

    expect(res.body).toMatchObject({
      success: false,
      message: 'No se pudo enviar el correo',
    });
  });
  describe('saving the receipt for the tenant app (SPEC 19)', () => {
    const ESTADIA = '64b7f0c2a1b2c3d4e5f60718';

    it('saves after the send and answers guardado: true', async () => {
      enviados.guardarConLimite.mockResolvedValue(true);
      const res = await withPdf(
        validFields(authed()).field('inquilinoId', ESTADIA),
      ).expect(201);

      expect(res.body).toEqual({
        success: true,
        message: 'Comprobante enviado',
        data: { id: 'email-123', guardado: true },
      });
      expect(enviados.guardarConLimite).toHaveBeenCalledTimes(1);
      const envio = enviados.guardarConLimite.mock.calls[0][0] as Record<
        string,
        unknown
      >;
      expect(envio).toMatchObject({
        inquilinoId: ESTADIA,
        tipo: 'pago',
        periodo: 'Marzo 2026',
        nombreArchivo: FILENAME,
        messageId: 'email-123',
      });
      expect(Buffer.compare(envio.pdf as Buffer, PDF)).toBe(0);
    });

    it('sends without inquilinoId and answers guardado: false', async () => {
      const res = await withPdf(validFields(authed())).expect(201);

      expect((res.body as { data: unknown }).data).toEqual({
        id: 'email-123',
        guardado: false,
      });
      expect(enviados.guardarConLimite.mock.calls[0][0]).toMatchObject({
        inquilinoId: undefined,
      });
    });

    it.each([['no-es-un-id'], ['']])(
      'does not answer 400 to an invalid inquilinoId (%p)',
      async (inquilinoId) => {
        const res = await withPdf(
          validFields(authed()).field('inquilinoId', inquilinoId),
        ).expect(201);
        expect(
          (res.body as { data: { guardado: boolean } }).data.guardado,
        ).toBe(false);
      },
    );

    it.each([
      ['502', new BadGatewayException('No se pudo enviar el correo'), 502],
      [
        '503',
        new ServiceUnavailableException('Envío de correo no configurado'),
        503,
      ],
    ])(
      'saves nothing when the send fails with %s',
      async (_c, error, status) => {
        mailService.sendReceipt.mockRejectedValue(error);
        await withPdf(
          validFields(authed()).field('inquilinoId', ESTADIA),
        ).expect(status);
        expect(enviados.guardarConLimite).not.toHaveBeenCalled();
      },
    );
  });
});
