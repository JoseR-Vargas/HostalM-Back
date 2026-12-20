import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';

export const TIPOS_UNIDAD = ['habitacion', 'apartamento'] as const;
export type TipoUnidad = (typeof TIPOS_UNIDAD)[number];

export type UnidadDocument = HydratedDocument<Unidad>;

@Schema({ timestamps: true, collection: 'unidades' })
export class Unidad {
  // `Schema.Types.ObjectId`: `Types.ObjectId` would make the path Mixed and store whatever arrives.
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Sede',
    required: true,
    index: true,
  })
  sede: Types.ObjectId;

  @Prop({ type: String, required: true, enum: TIPOS_UNIDAD })
  tipo: TipoUnidad;

  /** As typed by the admin: "3", "2A". */
  @Prop({ required: true, trim: true })
  identificador: string;

  /** `identificador` trimmed and upper-cased: "2a" and "2A" are the same unit. */
  @Prop({ required: true })
  identificadorNormalizado: string;

  @Prop({ default: true })
  activa: boolean;
}

export const UnidadSchema = SchemaFactory.createForClass(Unidad);

UnidadSchema.index(
  { sede: 1, tipo: 1, identificadorNormalizado: 1 },
  { unique: true },
);

export function normalizarIdentificador(identificador: string): string {
  return identificador.trim().toUpperCase();
}

const TIPO_LABEL: Record<TipoUnidad, string> = {
  habitacion: 'Habitación',
  apartamento: 'Apartamento',
};

/** "Habitación 3", "Apartamento 2A". */
export function etiquetaUnidad(unidad: {
  tipo: TipoUnidad;
  identificador: string;
}): string {
  return `${TIPO_LABEL[unidad.tipo]} ${unidad.identificador.trim()}`;
}
