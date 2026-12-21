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

  it('allows one current tenant per unit and one current stay per DNI', () => {
    const current = { partialFilterExpression: { fechaSalida: null } };
    expect(InquilinoSchema.indexes()).toEqual(
      expect.arrayContaining([
        [{ unidad: 1 }, expect.objectContaining({ unique: true, ...current })],
        [
          { dniNormalizado: 1 },
          expect.objectContaining({ unique: true, ...current }),
        ],
      ]),
    );
  });
});
