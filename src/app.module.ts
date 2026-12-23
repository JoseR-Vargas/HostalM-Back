import { Module, OnModuleInit } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { MongooseModule } from '@nestjs/mongoose';
import { AppController } from './app.controller';
import { AppService } from './app.service';
import { AuthModule } from './auth/auth.module';
import { ContadoresModule } from './contadores/contadores.module';
import { VouchersModule } from './vouchers/vouchers.module';
import { CalculosMedidorModule } from './calculos-medidor/calculos-medidor.module';
import { ComprobantesModule } from './comprobantes/comprobantes.module';
import { SedesModule } from './sedes/sedes.module';
import { AuthService } from './auth/auth.service';
import { SedesService } from './sedes/sedes.service';
import { InquilinosModule } from './inquilinos/inquilinos.module';
import { UploadsModule } from './uploads/uploads.module';
import { InquilinosAuthModule } from './auth/inquilinos-auth.module';
import { InquilinosService } from './inquilinos/inquilinos.service';
import { databaseConfig } from './config/database.config';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: '.env',
    }),
    MongooseModule.forRootAsync({
      imports: [ConfigModule],
      inject: [ConfigService],
      useFactory: databaseConfig,
    }),
    AuthModule,
    ContadoresModule,
    VouchersModule,
    CalculosMedidorModule,
    ComprobantesModule,
    SedesModule,
    InquilinosModule,
    UploadsModule,
    InquilinosAuthModule,
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements OnModuleInit {
  constructor(
    private authService: AuthService,
    private sedesService: SedesService,
    private inquilinosService: InquilinosService,
  ) {}

  async onModuleInit() {
    // Crear usuario administrador inicial
    await this.authService.createInitialUser();
    // Convertir a ObjectId las unidades guardadas con la sede como texto
    await this.sedesService.migrarSedeDeUnidades();
    // Completar la sede de las estadías y reemplazar el índice de unidad (SPEC 05)
    await this.inquilinosService.migrarSedeEIndiceDeInquilinos();
    // Crear la sede principal (Hostal Mayelewoo) si todavía no existe
    await this.sedesService.asegurarSedePrincipal();
  }
}
