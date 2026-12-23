import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { ContadoresService } from './contadores.service';
import { ContadoresController } from './contadores.controller';
import { Contador, ContadorSchema } from './schemas/contador.schema';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

@Module({
  imports: [
    MongooseModule.forFeature([
      { name: Contador.name, schema: ContadorSchema },
    ]),
    AuthModule,
  ],
  controllers: [ContadoresController],
  providers: [ContadoresService, JwtAuthGuard],
  exports: [ContadoresService],
})
export class ContadoresModule {}
