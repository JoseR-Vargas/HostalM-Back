import { Module } from '@nestjs/common';
import { AuthModule } from '../auth/auth.module';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UploadsController } from './uploads.controller';

/** Admin-only access to the legacy files under `uploads/` (replaces the public static folder). */
@Module({
  imports: [AuthModule],
  controllers: [UploadsController],
  providers: [JwtAuthGuard],
})
export class UploadsModule {}
