import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { User } from '../auth/schemas/user.schema';
import { ComprobantesController } from './comprobantes.controller';
import { ComprobantesModule } from './comprobantes.module';
import { MailService } from './mail.service';

describe('ComprobantesModule', () => {
  it('resolves the controller, the mail service and the JWT guard dependencies', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_SECRET: 'test-secret' })],
        }),
        ComprobantesModule,
      ],
    })
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .compile();

    expect(moduleRef.get(ComprobantesController)).toBeInstanceOf(
      ComprobantesController,
    );
    expect(moduleRef.get(MailService)).toBeInstanceOf(MailService);
    await moduleRef.close();
  });
});
