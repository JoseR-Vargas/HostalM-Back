import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { User, UserSchema } from '../auth/schemas/user.schema';
import {
  CalculoMedidor,
  CalculoMedidorSchema,
} from '../calculos-medidor/schemas/calculo-medidor.schema';
import { Sede, SedeSchema } from '../sedes/schemas/sede.schema';
import { Unidad, UnidadSchema } from '../sedes/schemas/unidad.schema';
import { Voucher, VoucherSchema } from '../vouchers/schemas/voucher.schema';
import { InquilinosController } from './inquilinos.controller';
import { InquilinosService } from './inquilinos.service';
import { Inquilino, InquilinoSchema } from './schemas/inquilino.schema';

@Module({
  imports: [
    AuthModule,
    MongooseModule.forFeature([
      { name: Inquilino.name, schema: InquilinoSchema },
      // Read here to check that the unit and its sede are active.
      { name: Unidad.name, schema: UnidadSchema },
      { name: Sede.name, schema: SedeSchema },
      // Tenant accounts: `tieneCuenta`, DNI changes and password resets.
      { name: User.name, schema: UserSchema },
      // The tenant's own history (SPEC 16).
      { name: Voucher.name, schema: VoucherSchema },
      { name: CalculoMedidor.name, schema: CalculoMedidorSchema },
    ]),
  ],
  controllers: [InquilinosController],
  providers: [InquilinosService, JwtAuthGuard],
  exports: [InquilinosService],
})
export class InquilinosModule {}
