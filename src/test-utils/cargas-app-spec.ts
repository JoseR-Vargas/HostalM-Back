// Test helper (the "-spec.ts" suffix keeps it out of the production build; it holds no tests).
import { INestApplication, Type, ValidationPipe } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { JwtModule, JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { Types } from 'mongoose';
import { App } from 'supertest/types';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { AllExceptionsFilter } from '../common/filters/all-exceptions.filter';
import { InquilinosService } from '../inquilinos/inquilinos.service';

const SECRET = 'test-secret';

/** What `InquilinosService.estadiaParaCargar` returns for a confirmed tenant in unit «4». */
export const CARGA = {
  inquilino: new Types.ObjectId(),
  unidad: new Types.ObjectId(),
  nombre: 'Jennifer',
  apellido: 'Martínez',
  dni: '12.345.678',
  email: 'jennifer@example.com',
  identificador: '4',
};

/**
 * A Nest app with one upload controller, the real JWT and role guards, the global setup of
 * src/main.ts, and the given service mocks. Returns tokens for each role.
 */
export async function cargasApp(
  controller: Type<unknown>,
  providers: { provide: unknown; useValue: unknown }[],
  inquilinos: Partial<Record<keyof InquilinosService, jest.Mock>>,
) {
  const moduleRef = await Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        ignoreEnvFile: true,
        load: [() => ({ JWT_SECRET: SECRET })],
      }),
      JwtModule.register({ secret: SECRET }),
    ],
    controllers: [controller],
    providers: [
      JwtAuthGuard,
      { provide: InquilinosService, useValue: inquilinos },
      ...(providers as { provide: string; useValue: unknown }[]),
    ],
  }).compile();

  const app: INestApplication<App> = moduleRef.createNestApplication();
  app.useGlobalFilters(new AllExceptionsFilter());
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  await app.init();
  const jwt = moduleRef.get(JwtService);
  return {
    app,
    tenant: `Bearer ${jwt.sign({ sub: 'cuenta-1', role: 'inquilino' })}`,
    admin: `Bearer ${jwt.sign({ sub: 'admin-1', role: 'admin' })}`,
  };
}
