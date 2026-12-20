import {
  BadGatewayException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';
import { MailService } from './mail.service';

const sendMail = jest.fn();

jest.mock('nodemailer', () => ({
  createTransport: jest.fn(() => ({ sendMail })),
}));

const RECEIPT = {
  to: ['ana@example.com'],
  subject: 'Comprobante de pago – Ana – Marzo 2026',
  text: 'body',
  html: '<p>body</p>',
  attachment: {
    filename: 'comprobante.pdf',
    content: Buffer.from('%PDF-1.4'),
  },
};

const GMAIL = {
  GMAIL_USER: 'hostal@gmail.com',
  GMAIL_APP_PASSWORD: 'abcd efgh ijkl mnop',
};

function serviceWith(env: Record<string, string | undefined>): MailService {
  return new MailService({
    get: (key: string) => env[key],
  } as unknown as ConfigService);
}

describe('MailService', () => {
  beforeEach(() => {
    sendMail.mockReset();
    jest.mocked(createTransport).mockClear();
  });

  it('sends the email through Gmail SMTP with the PDF attached and returns the message id', async () => {
    sendMail.mockResolvedValue({ messageId: '<id-1@gmail.com>' });

    await expect(serviceWith(GMAIL).sendReceipt(RECEIPT)).resolves.toEqual({
      id: '<id-1@gmail.com>',
    });

    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        host: 'smtp.gmail.com',
        port: 587,
        secure: false,
        auth: { user: 'hostal@gmail.com', pass: 'abcdefghijklmnop' },
      }),
    );
    expect(sendMail).toHaveBeenCalledWith({
      from: '"Hostal Mayelewoo" <hostal@gmail.com>',
      replyTo: 'hostal@gmail.com',
      to: ['ana@example.com'],
      subject: RECEIPT.subject,
      text: 'body',
      html: '<p>body</p>',
      attachments: [
        {
          filename: 'comprobante.pdf',
          content: RECEIPT.attachment.content,
          contentType: 'application/pdf',
        },
      ],
    });
  });

  it('removes the spaces Google shows in the app password (and stray whitespace)', async () => {
    sendMail.mockResolvedValue({ messageId: 'id' });

    await serviceWith({
      GMAIL_USER: ' hostal@gmail.com ',
      GMAIL_APP_PASSWORD: ' abcd efgh ijkl mnop\n',
    }).sendReceipt(RECEIPT);

    expect(createTransport).toHaveBeenCalledWith(
      expect.objectContaining({
        auth: { user: 'hostal@gmail.com', pass: 'abcdefghijklmnop' },
      }),
    );
  });

  it('uses MAIL_FROM as the sender when it is set', async () => {
    sendMail.mockResolvedValue({ messageId: 'id' });

    await serviceWith({
      ...GMAIL,
      MAIL_FROM: 'Hostal <hostal@gmail.com>',
    }).sendReceipt(RECEIPT);

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ from: 'Hostal <hostal@gmail.com>' }),
    );
  });

  it('uses MAIL_REPLY_TO as the reply address when it is set', async () => {
    sendMail.mockResolvedValue({ messageId: 'id' });

    await serviceWith({
      ...GMAIL,
      MAIL_REPLY_TO: ' recepcion@example.com ',
    }).sendReceipt(RECEIPT);

    expect(sendMail).toHaveBeenCalledWith(
      expect.objectContaining({ replyTo: 'recepcion@example.com' }),
    );
  });

  it.each([
    ['GMAIL_USER', { GMAIL_APP_PASSWORD: 'secret' }],
    ['GMAIL_APP_PASSWORD', { GMAIL_USER: 'hostal@gmail.com' }],
    ['GMAIL_APP_PASSWORD (empty)', { ...GMAIL, GMAIL_APP_PASSWORD: '' }],
  ])('throws 503 when %s is missing', async (_missing, env) => {
    const promise = serviceWith(env).sendReceipt(RECEIPT);

    await expect(promise).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(promise).rejects.toThrow('Envío de correo no configurado');
    expect(createTransport).not.toHaveBeenCalled();
    expect(sendMail).not.toHaveBeenCalled();
  });

  it('throws 502 when Gmail rejects the email or the connection fails', async () => {
    sendMail.mockRejectedValue(
      Object.assign(new Error('Invalid login'), { code: 'EAUTH' }),
    );
    const promise = serviceWith(GMAIL).sendReceipt(RECEIPT);

    await expect(promise).rejects.toBeInstanceOf(BadGatewayException);
    await expect(promise).rejects.toThrow('No se pudo enviar el correo');
  });
});
