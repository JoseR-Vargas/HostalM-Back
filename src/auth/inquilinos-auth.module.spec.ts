import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { CalculoMedidor } from '../calculos-medidor/schemas/calculo-medidor.schema';
import { ComprobanteEnviado } from '../comprobantes/schemas/comprobante-enviado.schema';
import { Inquilino } from '../inquilinos/schemas/inquilino.schema';
import { Sede } from '../sedes/schemas/sede.schema';
import { Unidad } from '../sedes/schemas/unidad.schema';
import { Voucher } from '../vouchers/schemas/voucher.schema';
import { GoogleAuthService } from './google-auth.service';
import { InquilinosAuthController } from './inquilinos-auth.controller';
import { InquilinosAuthModule } from './inquilinos-auth.module';
import { InquilinosAuthService } from './inquilinos-auth.service';
import { User } from './schemas/user.schema';

/** No stay found: `findOne(...).lean()` and `findOne(...).sort(...).lean()` resolve null. */
const sinEstadia = {
  findOne: () => ({
    lean: () => Promise.resolve(null),
    sort: () => ({ lean: () => Promise.resolve(null) }),
  }),
};

const compilar = () =>
  Test.createTestingModule({
    imports: [
      ConfigModule.forRoot({
        isGlobal: true,
        ignoreEnvFile: true,
        load: [() => ({ JWT_SECRET: 'test-secret' })],
      }),
      InquilinosAuthModule,
    ],
  })
    .overrideProvider(getModelToken(User.name))
    .useValue({})
    .overrideProvider(getModelToken(Inquilino.name))
    .useValue(sinEstadia)
    .overrideProvider(getModelToken(Unidad.name))
    .useValue({})
    .overrideProvider(getModelToken(Sede.name))
    .useValue({})
    .overrideProvider(getModelToken(Voucher.name))
    .useValue({})
    .overrideProvider(getModelToken(CalculoMedidor.name))
    .useValue({})
    .overrideProvider(getModelToken(ComprobanteEnviado.name))
    .useValue({})
    .compile();

describe('InquilinosAuthModule', () => {
  it('resolves the controller and both services', async () => {
    const moduleRef = await compilar();

    expect(moduleRef.get(InquilinosAuthController)).toBeInstanceOf(
      InquilinosAuthController,
    );
    expect(moduleRef.get(InquilinosAuthService)).toBeInstanceOf(
      InquilinosAuthService,
    );
    expect(moduleRef.get(GoogleAuthService)).toBeInstanceOf(GoogleAuthService);
    await moduleRef.close();
  });

  it('signs the tenant token for 7 days and keeps the 24 h default for the admin (SPEC 16)', async () => {
    const moduleRef = await compilar();
    const jwt = moduleRef.get(JwtService, { strict: false });
    const { access_token } = await moduleRef
      .get(InquilinosAuthService)
      .sesion({ _id: 'u1', email: 'ana@x.com', dniNormalizado: '1' } as never);

    const inquilino = jwt.verify<{ iat: number; exp: number; role: string }>(
      access_token,
    );
    expect(inquilino.role).toBe('inquilino');
    expect(inquilino.exp - inquilino.iat).toBe(7 * 24 * 60 * 60);

    // AuthService signs the admin token with the module default (auth.service.spec pins it passes no options).
    const admin = jwt.verify<{ iat: number; exp: number }>(
      jwt.sign({ sub: 'a1', role: 'admin' }),
    );
    expect(admin.exp - admin.iat).toBe(24 * 60 * 60);
    await moduleRef.close();
  });
});
