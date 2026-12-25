import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { User } from '../auth/schemas/user.schema';
import { Inquilino } from '../inquilinos/schemas/inquilino.schema';
import { Sede } from './schemas/sede.schema';
import { Unidad } from './schemas/unidad.schema';
import { SedesController } from './sedes.controller';
import { SedesModule } from './sedes.module';
import { SedesService } from './sedes.service';
import { UnidadesController } from './unidades.controller';
import { CalculoMedidor } from '../calculos-medidor/schemas/calculo-medidor.schema';
import { ComprobanteEnviado } from '../comprobantes/schemas/comprobante-enviado.schema';
import { Voucher } from '../vouchers/schemas/voucher.schema';

describe('SedesModule', () => {
  it('resolves both controllers, the service and the JWT guard dependencies', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_SECRET: 'test-secret' })],
        }),
        SedesModule,
      ],
    })
      .overrideProvider(getModelToken(User.name))
      .useValue({})
      .overrideProvider(getModelToken(Sede.name))
      .useValue({})
      .overrideProvider(getModelToken(Unidad.name))
      .useValue({})
      .overrideProvider(getModelToken(Inquilino.name))
      .useValue({})
      .overrideProvider(getModelToken(Voucher.name))
      .useValue({})
      .overrideProvider(getModelToken(CalculoMedidor.name))
      .useValue({})
      .overrideProvider(getModelToken(ComprobanteEnviado.name))
      .useValue({})
      .compile();

    expect(moduleRef.get(SedesController)).toBeInstanceOf(SedesController);
    expect(moduleRef.get(UnidadesController)).toBeInstanceOf(
      UnidadesController,
    );
    expect(moduleRef.get(SedesService)).toBeInstanceOf(SedesService);
    await moduleRef.close();
  });
});
