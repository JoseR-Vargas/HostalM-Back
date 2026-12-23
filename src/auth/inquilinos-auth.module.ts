import { Module } from '@nestjs/common';
import { MongooseModule } from '@nestjs/mongoose';
import { InquilinosModule } from '../inquilinos/inquilinos.module';
import { AuthModule } from './auth.module';
import { GoogleAuthService } from './google-auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { InquilinosAuthController } from './inquilinos-auth.controller';
import { InquilinosAuthService } from './inquilinos-auth.service';
import { User, UserSchema } from './schemas/user.schema';

/** Tenant sign-up and sign-in (password and Google). Separate from AuthModule to avoid a cycle with InquilinosModule. */
@Module({
  imports: [
    AuthModule,
    InquilinosModule,
    MongooseModule.forFeature([{ name: User.name, schema: UserSchema }]),
  ],
  controllers: [InquilinosAuthController],
  providers: [InquilinosAuthService, GoogleAuthService, JwtAuthGuard],
})
export class InquilinosAuthModule {}
