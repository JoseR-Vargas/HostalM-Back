import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { ComprobantesController } from './comprobantes.controller';
import { MailService } from './mail.service';

@Module({
  imports: [AuthModule],
  controllers: [ComprobantesController],
  providers: [MailService, JwtAuthGuard],
})
export class ComprobantesModule {}
