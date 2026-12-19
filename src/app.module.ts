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
import { AuthService } from './auth/auth.service';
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
  ],
  controllers: [AppController],
  providers: [AppService],
})
export class AppModule implements OnModuleInit {
  constructor(private authService: AuthService) {}

  async onModuleInit() {
    // Crear usuario administrador inicial
    await this.authService.createInitialUser();
  }
}
