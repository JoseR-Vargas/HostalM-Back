import {
  BadGatewayException,
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createTransport } from 'nodemailer';

export const MAIL_NOT_CONFIGURED_MESSAGE = 'Envío de correo no configurado';
export const MAIL_SEND_FAILED_MESSAGE = 'No se pudo enviar el correo';

// Gmail SMTP submission with STARTTLS. Vercel only blocks outbound port 25.
const GMAIL_SMTP = { host: 'smtp.gmail.com', port: 587, secure: false };
// Fail fast instead of hanging until the serverless function times out.
const SMTP_TIMEOUT_MS = 10_000;

export interface ReceiptMail {
  to: string[];
  subject: string;
  text: string;
  html: string;
  attachment: { filename: string; content: Buffer };
}

/** Sends receipt emails from the hostel's Gmail account (app password). */
@Injectable()
export class MailService {
  private readonly logger = new Logger(MailService.name);

  constructor(private readonly configService: ConfigService) {}

  async sendReceipt({
    to,
    subject,
    text,
    html,
    attachment,
  }: ReceiptMail): Promise<{ id: string }> {
    const user = this.configService.get<string>('GMAIL_USER')?.trim();
    // Google shows app passwords as "abcd efgh ijkl mnop"; the spaces are not part of it.
    const pass = this.configService
      .get<string>('GMAIL_APP_PASSWORD')
      ?.replace(/\s+/g, '');

    if (!user || !pass) {
      this.logger.error(
        'GMAIL_USER and GMAIL_APP_PASSWORD are required to send emails',
      );
      throw new ServiceUnavailableException(MAIL_NOT_CONFIGURED_MESSAGE);
    }

    const from =
      this.configService.get<string>('MAIL_FROM') ||
      `"Hostal Mayelewoo" <${user}>`;
    // An explicit reply address lets clients answer, which also helps Gmail trust the sender.
    const replyTo =
      this.configService.get<string>('MAIL_REPLY_TO')?.trim() || user;
    const transporter = createTransport({
      ...GMAIL_SMTP,
      auth: { user, pass },
      connectionTimeout: SMTP_TIMEOUT_MS,
      greetingTimeout: SMTP_TIMEOUT_MS,
      socketTimeout: SMTP_TIMEOUT_MS,
    });

    try {
      // Awaited on purpose: on serverless hosts work after the response is not guaranteed to run.
      const info = await transporter.sendMail({
        from,
        replyTo,
        to,
        subject,
        text,
        html,
        attachments: [
          {
            filename: attachment.filename,
            content: attachment.content,
            contentType: 'application/pdf',
          },
        ],
      });
      // Gmail accepting the message is not proof of delivery; keep its verdict per recipient.
      this.logger.log(
        `Receipt mail ${info.messageId} accepted=${JSON.stringify(info.accepted)} rejected=${JSON.stringify(info.rejected)} response="${info.response}"`,
      );
      return { id: info.messageId };
    } catch (error) {
      this.logger.error(
        'Gmail SMTP failed to send the receipt',
        error instanceof Error ? error.stack : String(error),
      );
      throw new BadGatewayException(MAIL_SEND_FAILED_MESSAGE);
    }
  }
}
