import {
  BadGatewayException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { MailService } from './mail.service';

const sendMock = jest.fn();

jest.mock('resend', () => ({
  Resend: jest.fn().mockImplementation(() => ({ emails: { send: sendMock } })),
}));

const RECEIPT = {
  to: ['ana@example.com'],
  subject: 'Comprobante de pago – Ana – Marzo 2026',
  text: 'body',
  attachment: { filename: 'comprobante.pdf', content: Buffer.from('%PDF-1.4') },
};

function serviceWith(env: Record<string, string | undefined>): MailService {
  return new MailService({
    get: (key: string) => env[key],
  } as unknown as ConfigService);
}

describe('MailService', () => {
  beforeEach(() => sendMock.mockReset());

  it('sends the email with the PDF attached and returns the Resend id', async () => {
    sendMock.mockResolvedValue({ data: { id: 'email-123' }, error: null });
    const service = serviceWith({
      RESEND_API_KEY: 're_test',
      MAIL_FROM: 'Hostal <a@b.com>',
    });

    await expect(service.sendReceipt(RECEIPT)).resolves.toEqual({
      id: 'email-123',
    });

    expect(sendMock).toHaveBeenCalledWith({
      from: 'Hostal <a@b.com>',
      to: ['ana@example.com'],
      subject: RECEIPT.subject,
      text: 'body',
      attachments: [
        { filename: 'comprobante.pdf', content: RECEIPT.attachment.content },
      ],
    });
  });

  it.each([
    ['RESEND_API_KEY', { MAIL_FROM: 'Hostal <a@b.com>' }],
    ['MAIL_FROM', { RESEND_API_KEY: 're_test' }],
    ['RESEND_API_KEY (empty)', { RESEND_API_KEY: '', MAIL_FROM: 'a@b.com' }],
  ])('throws 503 when %s is missing', async (_missing, env) => {
    const promise = serviceWith(env).sendReceipt(RECEIPT);

    await expect(promise).rejects.toBeInstanceOf(ServiceUnavailableException);
    await expect(promise).rejects.toThrow('Envío de correo no configurado');
    expect(sendMock).not.toHaveBeenCalled();
  });

  it('throws 502 when Resend returns an error', async () => {
    sendMock.mockResolvedValue({
      data: null,
      error: { name: 'validation_error', message: 'bad' },
    });
    const promise = serviceWith({
      RESEND_API_KEY: 're_test',
      MAIL_FROM: 'a@b.com',
    }).sendReceipt(RECEIPT);

    await expect(promise).rejects.toBeInstanceOf(BadGatewayException);
    await expect(promise).rejects.toThrow('No se pudo enviar el correo');
  });

  it('throws 502 when the request to Resend fails', async () => {
    sendMock.mockRejectedValue(new Error('network down'));
    const promise = serviceWith({
      RESEND_API_KEY: 're_test',
      MAIL_FROM: 'a@b.com',
    }).sendReceipt(RECEIPT);

    await expect(promise).rejects.toBeInstanceOf(BadGatewayException);
    await expect(promise).rejects.toThrow('No se pudo enviar el correo');
  });
});
