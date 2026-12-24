import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export type InquilinoDocument = HydratedDocument<Inquilino>;

export interface LecturaCorregida {
  valor: number;
  motivo: string;
  fecha: Date;
}

const LecturaCorregidaSchema = new MongooseSchema<LecturaCorregida>(
  {
    valor: { type: Number, required: true },
    motivo: { type: String, required: true },
    fecha: { type: Date, required: true },
  },
  { _id: false },
);

/** One record per stay: a tenant is current while `fechaSalida` is null. */
@Schema({ timestamps: true, collection: 'inquilinos' })
export class Inquilino {
  @Prop({ required: true, trim: true })
  nombre: string;

  @Prop({ required: true, trim: true })
  apellido: string;

  /** As typed: "12.345.678". */
  @Prop({ required: true, trim: true })
  dni: string;

  /** `dni` without dots, spaces or dashes, upper-cased: "12345678". */
  @Prop({ required: true })
  dniNormalizado: string;

  @Prop({ required: true, trim: true, lowercase: true })
  email: string;

  @Prop({ type: String, trim: true, lowercase: true })
  email2?: string;

  // No plain `index: true`: it would take the name `unidad_1` and block the partial unique index below.
  // `Schema.Types.ObjectId`: `Types.ObjectId` would make the path Mixed and store whatever arrives.
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Sede',
    required: true,
    index: true,
  })
  sede: Types.ObjectId;

  /** `null` while the tenant is pending (registered but without a unit yet). */
  @Prop({ type: MongooseSchema.Types.ObjectId, ref: 'Unidad', default: null })
  unidad: Types.ObjectId | null;

  @Prop({ type: Date, required: true })
  fechaEntrada: Date;

  @Prop({ type: Date, default: null })
  fechaSalida: Date | null;

  /**
   * SPEC 17: an admin correction of the meter reading. The next reading of the stay uses `valor`
   * as its anterior, and the field goes back to null.
   */
  @Prop({ type: LecturaCorregidaSchema, default: null })
  lecturaCorregida: LecturaCorregida | null;
}

export const InquilinoSchema = SchemaFactory.createForClass(Inquilino);

/** Name of the unit index; the previous one, `unidad_1`, also covered pending stays. */
export const UNIDAD_INDEX_NAME = 'unidad_vigente_1';

/** Partial filter of the unit index: current stays that have a unit (pending stays have `null`). */
export const UNIDAD_INDEX_FILTER = {
  fechaSalida: null,
  unidad: { $type: 'objectId' },
};

// One current tenant per unit, and one current stay per DNI (pending tenants included).
InquilinoSchema.index(
  { unidad: 1 },
  {
    name: UNIDAD_INDEX_NAME,
    unique: true,
    partialFilterExpression: UNIDAD_INDEX_FILTER,
  },
);
InquilinoSchema.index(
  { dniNormalizado: 1 },
  { unique: true, partialFilterExpression: { fechaSalida: null } },
);

export function normalizarDni(dni: string): string {
  return dni.replace(/[\s.-]/g, '').toUpperCase();
}
