import {
  ArgumentsHost,
  BadRequestException,
  Body,
  Catch,
  Controller,
  ExceptionFilter,
  HttpCode,
  Post,
  PayloadTooLargeException,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { ComprobantesEnviadosService } from './comprobantes-enviados.service';
import { EnviarComprobanteDto } from './dto/enviar-comprobante.dto';
import { MailService } from './mail.service';
import { buildReceiptEmail } from './receipt-email';

export const MAX_PDF_BYTES = 5 * 1024 * 1024;
const PDF_TOO_LARGE_MESSAGE = 'El PDF supera el máximo de 5 MB';

/** Fields of the multer memory-storage file this endpoint uses. */
interface UploadedPdf {
  originalname: string;
  mimetype: string;
  buffer: Buffer;
}

/** Multer reports an oversized file as 413; the receipt contract answers 400. */
@Catch(PayloadTooLargeException)
class PdfTooLargeFilter implements ExceptionFilter {
  private readonly fallback = new AllExceptionsFilter();

  catch(_exception: PayloadTooLargeException, host: ArgumentsHost): void {
    this.fallback.catch(new BadRequestException(PDF_TOO_LARGE_MESSAGE), host);
  }
}

@Controller('comprobantes')
export class ComprobantesController {
  constructor(
    private readonly mailService: MailService,
    private readonly enviados: ComprobantesEnviadosService,
  ) {}

  @Post('enviar')
  @HttpCode(201)
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('admin')
  @UseFilters(PdfTooLargeFilter)
  @UseInterceptors(
    FileInterceptor('file', {
      // No storage option: multer keeps the file in memory (file.buffer).
      limits: { fileSize: MAX_PDF_BYTES, files: 1 },
    }),
  )
  async enviar(
    @Body() dto: EnviarComprobanteDto,
    @UploadedFile() file?: UploadedPdf,
  ) {
    if (!file) {
      throw new BadRequestException('El archivo PDF es obligatorio');
    }
    if (file.mimetype !== 'application/pdf') {
      throw new BadRequestException('El archivo debe ser un PDF');
    }

    const { subject, text, html } = buildReceiptEmail(dto);
    const { id } = await this.mailService.sendReceipt({
      to: dto.destinatarios,
      subject,
      text,
      html,
      attachment: { filename: file.originalname, content: file.buffer },
    });

    // SPEC 19: saved for the tenant app only after the email went out; never fails the send.
    // SPEC 20: the response waits for the save at most 5 seconds.
    const guardado = await this.enviados.guardarConLimite({
      inquilinoId: dto.inquilinoId,
      tipo: dto.tipo,
      periodo: dto.periodo,
      pdf: file.buffer,
      nombreArchivo: file.originalname,
      messageId: id,
    });

    return {
      success: true,
      message: 'Comprobante enviado',
      data: { id, guardado },
    };
  }
}
