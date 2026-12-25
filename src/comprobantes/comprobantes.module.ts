import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import {
  Inquilino,
  InquilinoSchema,
} from '../inquilinos/schemas/inquilino.schema';
import { ComprobantesEnviadosService } from './comprobantes-enviados.service';
import { ComprobantesController } from './comprobantes.controller';
import { MailService } from './mail.service';
import {
  ComprobanteEnviado,
  ComprobanteEnviadoSchema,
} from './schemas/comprobante-enviado.schema';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      // SPEC 19: sent receipts are saved for a current stay.
      { name: ComprobanteEnviado.name, schema: ComprobanteEnviadoSchema },
      { name: Inquilino.name, schema: InquilinoSchema },
    ]),
  ],
  controllers: [ComprobantesController],
  providers: [MailService, ComprobantesEnviadosService, JwtAuthGuard],
})
export class ComprobantesModule {}
