import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { Inquilino } from '../inquilinos/schemas/inquilino.schema';
import { Sede } from '../sedes/schemas/sede.schema';
import { Unidad } from '../sedes/schemas/unidad.schema';
import { GoogleAuthService } from './google-auth.service';
import { InquilinosAuthController } from './inquilinos-auth.controller';
import { InquilinosAuthModule } from './inquilinos-auth.module';
import { InquilinosAuthService } from './inquilinos-auth.service';
import { User } from './schemas/user.schema';

describe('InquilinosAuthModule', () => {
  it('resolves the controller and both services', async () => {
    const moduleRef = await Test.createTestingModule({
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
      .useValue({})
      .overrideProvider(getModelToken(Unidad.name))
      .useValue({})
      .overrideProvider(getModelToken(Sede.name))
      .useValue({})
      .compile();

    expect(moduleRef.get(InquilinosAuthController)).toBeInstanceOf(
      InquilinosAuthController,
    );
    expect(moduleRef.get(InquilinosAuthService)).toBeInstanceOf(
      InquilinosAuthService,
    );
    expect(moduleRef.get(GoogleAuthService)).toBeInstanceOf(GoogleAuthService);
    await moduleRef.close();
  });
});
