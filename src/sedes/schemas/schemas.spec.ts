import { SedeSchema } from './sede.schema';
import { UnidadSchema } from './unidad.schema';

// The 409 rules (case-insensitive names, one unit per type + identifier in a sede) rely on these
// Mongo unique indexes; the service only translates the duplicate-key error they raise.
describe('sedes schemas', () => {
  it('keeps sede names unique through the normalized name', () => {
    expect(SedeSchema.path('nombreNormalizado').options).toMatchObject({
      unique: true,
      required: true,
    });
  });

  it('keeps one unit per type and normalized identifier in each sede', () => {
    expect(UnidadSchema.indexes()).toContainEqual([
      { sede: 1, tipo: 1, identificadorNormalizado: 1 },
      expect.objectContaining({ unique: true }),
    ]);
  });

  it('stores the sede of a unit as a real ObjectId (not Mixed)', () => {
    expect(UnidadSchema.path('sede').instance).toBe('ObjectId');
  });

  it('only accepts the two unit types', () => {
    expect(UnidadSchema.path('tipo').options.enum).toEqual([
      'habitacion',
      'apartamento',
    ]);
  });
});
