import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { Inquilino } from '../inquilinos/schemas/inquilino.schema';
import { borrarComprobante, guardarComprobante } from './comprobantes.storage';
import type { ReceiptType } from './receipt-email';
import { ComprobanteEnviado } from './schemas/comprobante-enviado.schema';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

/** A receipt that was already sent by email. */
export interface EnvioRealizado {
  /** Raw form value: may be missing or not an id. */
  inquilinoId?: unknown;
  tipo: ReceiptType;
  periodo: string;
  pdf: Buffer;
  nombreArchivo: string;
  messageId: string;
}

/** Stores sent receipts for the tenant's app (SPEC 19). */
@Injectable()
export class ComprobantesEnviadosService {
  private readonly logger = new Logger(ComprobantesEnviadosService.name);

  constructor(
    @InjectModel(Inquilino.name)
    private readonly inquilinoModel: Model<Inquilino>,
    @InjectModel(ComprobanteEnviado.name)
    private readonly comprobanteModel: Model<ComprobanteEnviado>,
  ) {}

  /**
   * Stores the PDF and its record when `inquilinoId` is a current stay. Never throws: the email
   * already went out, so any failure only answers `false` (and is logged).
   */
  async guardar(envio: EnvioRealizado, ahora = new Date()): Promise<boolean> {
    const id =
      typeof envio.inquilinoId === 'string' ? envio.inquilinoId.trim() : '';
    // Only a 24-hex id: mongoose would also cast any 12-character string.
    if (!OBJECT_ID.test(id)) return false;

    let archivoId: Types.ObjectId | undefined;
    try {
      const estadia = await this.inquilinoModel
        .findById(id)
        .lean<{ _id: Types.ObjectId; fechaSalida?: Date | null } | null>();
      if (!estadia || estadia.fechaSalida) return false;

      const connection = this.inquilinoModel.db;
      archivoId = (await guardarComprobante(connection, envio.pdf, {
        nombreArchivo: envio.nombreArchivo,
        inquilino: estadia._id,
        tipo: envio.tipo,
      })) as unknown as Types.ObjectId;
      await this.comprobanteModel.create({
        inquilino: estadia._id,
        tipo: envio.tipo,
        periodo: envio.periodo,
        archivoId,
        nombreArchivo: envio.nombreArchivo,
        messageId: envio.messageId,
        enviadoEn: ahora,
      });
      return true;
    } catch (error) {
      this.logger.error(
        `No se pudo guardar el comprobante enviado (${envio.messageId})`,
        error instanceof Error ? error.stack : String(error),
      );
      if (archivoId) await this.borrarArchivoHuerfano(archivoId);
      return false;
    }
  }

  /** The record was not saved: the file is removed, or left as an orphan in the log. */
  private async borrarArchivoHuerfano(fileId: Types.ObjectId): Promise<void> {
    try {
      await borrarComprobante(this.inquilinoModel.db, fileId);
    } catch (error) {
      this.logger.error(
        `No se pudo borrar el archivo ${String(fileId)} del bucket comprobantes`,
        error instanceof Error ? error.stack : String(error),
      );
    }
  }
}
