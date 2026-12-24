import { InquilinoSchema } from '../../inquilinos/schemas/inquilino.schema';
import { CalculoMedidorSchema } from './calculo-medidor.schema';

// SPEC 17: the reading chain fields are stored by the backend only; old records keep null.
describe('calculos_medidor chain fields', () => {
  it('stores where the anterior came from, null by default', () => {
    const field = CalculoMedidorSchema.path('origenAnterior');
    expect(field.instance).toBe('String');
    expect(field.options).toMatchObject({
      enum: ['inicial', 'previa', 'correccion', null],
      default: null,
    });
  });

  it('stores the previous reading as a real ObjectId reference, null by default', () => {
    const field = CalculoMedidorSchema.path('medicionPrevia');
    expect(field.instance).toBe('ObjectId');
    expect(field.options).toMatchObject({
      ref: 'CalculoMedidor',
      default: null,
    });
  });

  it('stores the Argentina month as a string, null by default', () => {
    const field = CalculoMedidorSchema.path('mes');
    expect(field.instance).toBe('String');
    expect(field.options).toMatchObject({ default: null });
  });

  it('has a partial unique index: one reading per stay and month, old records excluded', () => {
    const indice = CalculoMedidorSchema.indexes().find(
      ([campos]) => campos.inquilino === 1 && campos.mes === 1,
    );
    expect(indice).toBeDefined();
    expect(indice![1]).toMatchObject({
      unique: true,
      partialFilterExpression: {
        inquilino: { $type: 'objectId' },
        mes: { $type: 'string' },
      },
    });
  });
});

describe('inquilinos lecturaCorregida', () => {
  it('stores the admin correction (valor, motivo, fecha), null by default', () => {
    expect(InquilinoSchema.path('lecturaCorregida.valor').instance).toBe(
      'Number',
    );
    expect(InquilinoSchema.path('lecturaCorregida.motivo').instance).toBe(
      'String',
    );
    expect(InquilinoSchema.path('lecturaCorregida.fecha').instance).toBe(
      'Date',
    );
    expect(InquilinoSchema.path('lecturaCorregida').options).toMatchObject({
      default: null,
    });
  });
});
