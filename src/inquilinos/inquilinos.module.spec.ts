import { ConfigModule } from '@nestjs/config';
import { getModelToken } from '@nestjs/mongoose';
import { Test } from '@nestjs/testing';
import { User } from '../auth/schemas/user.schema';
import { Sede } from '../sedes/schemas/sede.schema';
import { Unidad } from '../sedes/schemas/unidad.schema';
import { SedesModule } from '../sedes/sedes.module';
import { SedesService } from '../sedes/sedes.service';
import { InquilinosController } from './inquilinos.controller';
import { InquilinosModule } from './inquilinos.module';
import { InquilinosService } from './inquilinos.service';
import { Inquilino, InquilinoSchema } from './schemas/inquilino.schema';
import { CalculoMedidor } from '../calculos-medidor/schemas/calculo-medidor.schema';
import { ComprobanteEnviado } from '../comprobantes/schemas/comprobante-enviado.schema';
import { Voucher } from '../vouchers/schemas/voucher.schema';

describe('InquilinosModule', () => {
  it('resolves the controller and the service, and SedesModule can use it', async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [
        ConfigModule.forRoot({
          isGlobal: true,
          ignoreEnvFile: true,
          load: [() => ({ JWT_SECRET: 'test-secret' })],
        }),
        InquilinosModule,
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

    expect(moduleRef.get(InquilinosController)).toBeInstanceOf(
      InquilinosController,
    );
    expect(moduleRef.get(InquilinosService)).toBeInstanceOf(InquilinosService);
    expect(moduleRef.get(SedesService)).toBeInstanceOf(SedesService);
    await moduleRef.close();
  });
});

describe('Inquilino schema', () => {
  it('stores the unit of a stay as a real ObjectId (not Mixed)', () => {
    expect(InquilinoSchema.path('unidad').instance).toBe('ObjectId');
  });

  it('allows one current tenant per unit (pending stays excluded) and one current stay per DNI', () => {
    expect(InquilinoSchema.indexes()).toEqual(
      expect.arrayContaining([
        [
          { unidad: 1 },
          expect.objectContaining({
            unique: true,
            partialFilterExpression: {
              fechaSalida: null,
              unidad: { $type: 'objectId' },
            },
          }),
        ],
        [
          { dniNormalizado: 1 },
          expect.objectContaining({
            unique: true,
            partialFilterExpression: { fechaSalida: null },
          }),
        ],
      ]),
    );
  });

  it('stores the sede of every stay as a required ObjectId', () => {
    expect(InquilinoSchema.path('sede').instance).toBe('ObjectId');
    expect(InquilinoSchema.path('sede').isRequired).toBe(true);
  });

  it('allows a stay without unit (pending tenant)', () => {
    expect(InquilinoSchema.path('unidad').isRequired).toBeFalsy();
  });
});
