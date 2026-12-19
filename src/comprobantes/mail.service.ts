import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { Resend } from 'resend';

export const MAIL_NOT_CONFIGURED_MESSAGE = 'Envío de correo no configurado';
export const MAIL_SEND_FAILED_MESSAGE = 'No se pudo enviar el correo';

export interface ReceiptMail {
  to: string[];
  subject: string;
  text: string;
  attachment: { filename: string; content: Buffer };
}

/** Sends receipt emails through the Resend HTTP API. */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendReceipt({
    to,
    subject,
    text,
    attachment,
  }: ReceiptMail): Promise<{ id: string }> {
    const apiKey = this.configService.get<string>('RESEND_API_KEY');
    const from = this.configService.get<string>('MAIL_FROM');

    if (!apiKey || !from) {
      this.logger.error(
        'RESEND_API_KEY and MAIL_FROM are required to send emails',
      );
      throw new ServiceUnavailableException(MAIL_NOT_CONFIGURED_MESSAGE);
    }

    let result: Awaited<ReturnType<Resend['emails']['send']>>;
    try {
      result = await new Resend(apiKey).emails.send({
        from,
        to,
        subject,
        text,
        attachments: [
          { filename: attachment.filename, content: attachment.content },
        ],
      });
    } catch (error) {
      this.logger.error(
        'Request to Resend failed',
        error instanceof Error ? error.stack : String(error),
      );
      throw new BadGatewayException(MAIL_SEND_FAILED_MESSAGE);
    }

    if (result.error || !result.data) {
      this.logger.error(
        `Resend rejected the email: ${result.error?.name} ${result.error?.message}`,
      );
      throw new BadGatewayException(MAIL_SEND_FAILED_MESSAGE);
    }

    return { id: result.data.id };
  }
}
