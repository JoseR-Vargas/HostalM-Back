import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument } from 'mongoose';

export type SedeDocument = HydratedDocument<Sede>;

@Schema({ timestamps: true, collection: 'sedes' })
export class Sede {
  @Prop({ required: true, trim: true })
  nombre: string;

  /** `nombre` trimmed and lower-cased; keeps names unique regardless of case. */
  @Prop({ required: true, trim: true, unique: true })
  nombreNormalizado: string;

  @Prop({ required: true, trim: true })
  direccion: string;

  /** True only for the seeded Hostal Mayelewoo. */
  @Prop({ default: false })
  principal: boolean;

  @Prop({ default: true })
  activa: boolean;
}

export const SedeSchema = SchemaFactory.createForClass(Sede);

export function normalizarNombreSede(nombre: string): string {
  return nombre.trim().toLowerCase();
}
