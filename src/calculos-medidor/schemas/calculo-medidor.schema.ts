import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { Document, Schema as MongooseSchema, Types } from 'mongoose';

export type CalculoMedidorDocument = CalculoMedidor & Document;

@Schema({
  timestamps: true,
  collection: 'calculos_medidor',
})
export class CalculoMedidor {
  @Prop({ required: true })
  nombre: string;

  @Prop({ required: true })
  apellido: string;

  @Prop({ required: true, index: true })
  dni: string;

  @Prop({ required: true, index: true })
  habitacion: string;

  @Prop({ required: true, type: Number })
  medicionAnterior: number;

  @Prop({ required: true, type: Number })
  medicionActual: number;

  @Prop({ required: true, type: Number })
  consumoCalculado: number;

  @Prop({ required: true, type: Number })
  montoTotal: number;

  @Prop({ required: true, type: Number })
  precioKWH: number;

  @Prop({ required: true })
  fechaRegistro: Date;

  // Foto de medición anterior
  @Prop({
    type: {
      filename: { type: String },
      mimeType: { type: String },
      size: { type: Number },
      data: { type: Buffer },
      uploadedAt: { type: Date, default: Date.now },
    },
    required: false,
  })
  fotoAnteriorData?: {
    filename: string;
    mimeType: string;
    size: number;
    data: Buffer;
    uploadedAt: Date;
  };

  // GridFS file id para foto anterior (si se usa almacenamiento en GridFS)
  @Prop({ type: Types.ObjectId, ref: 'calculosMedidor.files' })
  fotoAnteriorFileId?: Types.ObjectId;

  // Foto de medición actual
  @Prop({
    type: {
      filename: { type: String },
      mimeType: { type: String },
      size: { type: Number },
      data: { type: Buffer },
      uploadedAt: { type: Date, default: Date.now },
    },
    required: false,
  })
  fotoActualData?: {
    filename: string;
    mimeType: string;
    size: number;
    data: Buffer;
    uploadedAt: Date;
  };

  // GridFS file id para foto actual (si se usa almacenamiento en GridFS)
  @Prop({ type: Types.ObjectId, ref: 'calculosMedidor.files' })
  fotoActualFileId?: Types.ObjectId;

  @Prop({ type: Number })
  timestamp?: number;

  // SPEC 08: the stay and unit of the upload; null on records made before. `Schema.Types.ObjectId`:
  // `Types.ObjectId` would make the path Mixed.
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Inquilino',
    default: null,
    index: true,
  })
  inquilino: Types.ObjectId | null;

  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Unidad',
    default: null,
    index: true,
  })
  unidad: Types.ObjectId | null;

  // SPEC 17: the reading chain. Set by the backend only; null on records made before.
  @Prop({
    type: String,
    enum: ['inicial', 'previa', 'correccion', null],
    default: null,
  })
  origenAnterior: 'inicial' | 'previa' | 'correccion' | null;

  /** The reading whose current value became this anterior (only when `origenAnterior` is 'previa'). */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'CalculoMedidor',
    default: null,
  })
  medicionPrevia: Types.ObjectId | null;

  /** 'AAAA-MM' in Argentina time: one reading per stay and month. */
  @Prop({ type: String, default: null })
  mes: string | null;
}

export const CalculoMedidorSchema =
  SchemaFactory.createForClass(CalculoMedidor);

// Índices compuestos para búsquedas eficientes
CalculoMedidorSchema.index({ habitacion: 1, fechaRegistro: -1 });
CalculoMedidorSchema.index({ dni: 1, fechaRegistro: -1 });

// SPEC 17: one reading per stay and month, also under concurrent uploads. Old records have no
// `mes` (or no `inquilino`) and stay outside the index.
CalculoMedidorSchema.index(
  { inquilino: 1, mes: 1 },
  {
    unique: true,
    partialFilterExpression: {
      inquilino: { $type: 'objectId' },
      mes: { $type: 'string' },
    },
  },
);
