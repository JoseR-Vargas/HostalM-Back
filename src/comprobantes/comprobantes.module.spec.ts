import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { User } from '../auth/schemas/user.schema';
import { Inquilino } from '../inquilinos/schemas/inquilino.schema';
import { ComprobantesEnviadosService } from './comprobantes-enviados.service';
import { ComprobanteEnviado } from './schemas/comprobante-enviado.schema';
import { ComprobantesController } from './comprobantes.controller';
import { ComprobantesModule } from './comprobantes.module';
import { MailService } from './mail.service';

describe('ComprobantesModule', () => {
  it('resolves the controller, the mail and sent-receipt services and the JWT guard dependencies', async () => {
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
      .overrideProvider(getModelToken(Inquilino.name))
      .useValue({})
      .overrideProvider(getModelToken(ComprobanteEnviado.name))
      .useValue({})
      .compile();

    expect(moduleRef.get(ComprobantesController)).toBeInstanceOf(
      ComprobantesController,
    );
    expect(moduleRef.get(MailService)).toBeInstanceOf(MailService);
    expect(moduleRef.get(ComprobantesEnviadosService)).toBeInstanceOf(
      ComprobantesEnviadosService,
    );
    await moduleRef.close();
  });
});
