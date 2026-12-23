import type { Schema } from 'mongoose';
import { CalculoMedidorSchema } from '../../calculos-medidor/schemas/calculo-medidor.schema';
import { VoucherSchema } from './voucher.schema';

// SPEC 08: new uploads point at their stay and unit; records made before have null in both.
describe.each<[string, Schema]>([
  ['vouchers', VoucherSchema as unknown as Schema],
  ['calculosMedidor', CalculoMedidorSchema as unknown as Schema],
])('%s schema references', (_name, schema) => {
  it.each([
    ['inquilino', 'Inquilino'],
    ['unidad', 'Unidad'],
  ])(
    'stores %s as a real ObjectId (not Mixed), null by default and indexed',
    (path, ref) => {
      const field = schema.path(path);
      expect(field.instance).toBe('ObjectId');
      expect(field.options).toMatchObject({ ref, default: null, index: true });
    },
  );
});
