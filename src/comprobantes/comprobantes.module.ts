import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { ComprobantesController } from './comprobantes.controller';
import { MailService } from './mail.service';

@Module({
  imports: [AuthModule],
  controllers: [ComprobantesController],
  providers: [MailService],
})
export class ComprobantesModule {}
