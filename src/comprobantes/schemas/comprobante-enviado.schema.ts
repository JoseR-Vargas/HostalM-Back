import { Prop, Schema, SchemaFactory } from '@nestjs/mongoose';
import { HydratedDocument, Schema as MongooseSchema, Types } from 'mongoose';
import { RECEIPT_TYPES, type ReceiptType } from '../receipt-email';

export type ComprobanteEnviadoDocument = HydratedDocument<ComprobanteEnviado>;

/**
 * A receipt PDF sent by email to a current stay (SPEC 19). The bytes live in the `comprobantes`
 * GridFS bucket; the tenant sees it in `/app`.
 */
@Schema({ timestamps: true, collection: 'comprobantes_enviados' })
export class ComprobanteEnviado {
  /** The stay (`inquilinos._id`). */
  @Prop({
    type: MongooseSchema.Types.ObjectId,
    ref: 'Inquilino',
    required: true,
  })
  inquilino: Types.ObjectId;

  @Prop({ type: String, enum: RECEIPT_TYPES, required: true })
  tipo: ReceiptType;

  /** As sent in the form. */
  @Prop({ type: String, required: true })
  periodo: string;

  /** GridFS file id, bucket `comprobantes`. Never returned by the API. */
  @Prop({ type: MongooseSchema.Types.ObjectId, required: true })
  archivoId: Types.ObjectId;

  /** Original name of the uploaded PDF. */
  @Prop({ type: String, required: true })
  nombreArchivo: string;

  /** Id returned by MailService. */
  @Prop({ type: String, required: true })
  messageId: string;

  /** Send time: orders the list and is the row date. */
  @Prop({ type: Date, required: true })
  enviadoEn: Date;
}

export const ComprobanteEnviadoSchema =
  SchemaFactory.createForClass(ComprobanteEnviado);
ComprobanteEnviadoSchema.index({ inquilino: 1, tipo: 1, enviadoEn: -1 });
