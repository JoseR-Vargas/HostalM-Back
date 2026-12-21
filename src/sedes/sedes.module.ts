import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { InquilinosModule } from '../inquilinos/inquilinos.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Sede, SedeSchema } from './schemas/sede.schema';
import { Unidad, UnidadSchema } from './schemas/unidad.schema';
import { SedesController } from './sedes.controller';
import { SedesService } from './sedes.service';
import { UnidadesController } from './unidades.controller';

@Module({
  imports: [
    AuthModule,
    InquilinosModule,
    MongooseModule.forFeature([
      { name: Sede.name, schema: SedeSchema },
      { name: Unidad.name, schema: UnidadSchema },
    ]),
  ],
  controllers: [SedesController, UnidadesController],
  providers: [SedesService, JwtAuthGuard],
  exports: [SedesService],
})
export class SedesModule {}
