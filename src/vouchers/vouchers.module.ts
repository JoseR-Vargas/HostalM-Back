import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { VouchersController } from './vouchers.controller';
import { VouchersService } from './vouchers.service';
import { Voucher, VoucherSchema } from './schemas/voucher.schema';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { InquilinosModule } from '../inquilinos/inquilinos.module';

@Module({
  imports: [
    MongooseModule.forFeature([{ name: Voucher.name, schema: VoucherSchema }]),
    AuthModule,
    // SPEC 08: uploads take the identity from the tenant's stay.
    InquilinosModule,
  ],
  controllers: [VouchersController],
  providers: [VouchersService, JwtAuthGuard],
  exports: [VouchersService],
})
export class VouchersModule {}
