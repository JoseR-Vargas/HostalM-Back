import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel, InjectConnection } from '@nestjs/mongoose';
import { Connection, Model, Types } from 'mongoose';
import { GridFSBucket, ObjectId } from 'mongodb';
import {
  CalculoMedidor,
  CalculoMedidorDocument,
} from './schemas/calculo-medidor.schema';
import { CreateCalculoMedidorDto } from './dto/create-calculo-medidor.dto';
import { MemoryUploadedFile } from '../common/uploaded-file';
import { isDuplicateKeyOn } from '../common/mongo-errors';
import {
  EstadiaCarga,
  InquilinosService,
} from '../inquilinos/inquilinos.service';
import {
  AnteriorResuelta,
  calcularMedicion,
  LecturaCorregida,
  mesArgentina,
  rangoMesArgentina,
  resolverAnterior,
  UltimaMedicion,
} from './cadena';
import * as sharpModule from 'sharp';
const sharp = sharpModule.default || sharpModule;

/** Photo metadata as stored on the record; `data` only exists on legacy records. */
interface FotoMetadata {
  filename: string;
  mimeType: string;
  size: number;
  data?: Buffer;
  uploadedAt: Date;
}

/** A record as answered by the API: photo buffers removed, photo URLs added. */
export type CalculoMedidorRespuesta = Omit<
  CalculoMedidor,
  'fotoAnteriorData' | 'fotoActualData'
> & {
  _id: Types.ObjectId;
  fotoAnteriorData?: FotoMetadata;
  fotoActualData?: FotoMetadata;
  fotoAnteriorUrl?: string;
  fotoActualUrl?: string;
};

/** GET /api/calculos-medidor/anterior (SPEC 17). */
export type AnteriorDeEstadia = AnteriorResuelta & { yaCargoEsteMes: boolean };

/** Multipart text fields of a reading upload; only the readings are read, the rest is ignored. */
export interface EntradaMedicion {
  medicionAnterior?: unknown;
  medicionActual?: unknown;
}

const YA_CARGO_ESTE_MES = 'Ya cargaste la medición de este mes';
const MEDICION_NO_ENCONTRADA = 'Medición no encontrada';

/** What `borrar` needs of the reading it deletes (SPEC 18). */
interface MedicionABorrar {
  _id: Types.ObjectId;
  fotoAnteriorFileId?: Types.ObjectId;
  fotoActualFileId?: Types.ObjectId;
  fotoActualData?: FotoMetadata;
}

/**
 * Readings of the stay in the Argentina month of `ahora`. SPEC 08 readings have no `mes`, so they
 * count by their date; the unique index only covers readings with `mes`.
 */
function delMesDeEstadia(estadia: EstadiaCarga, ahora: Date) {
  const mes = mesArgentina(ahora);
  const { desde, hasta } = rangoMesArgentina(mes);
  return {
    inquilino: estadia.inquilino,
    $or: [{ mes }, { mes: null, fechaRegistro: { $gte: desde, $lt: hasta } }],
  };
}

export interface EstadisticasConsumo {
  habitacion: string;
  totalRegistros: number;
  totalConsumo: number;
  totalMonto: number;
  promedioConsumo: number;
  promedioMonto: number;
  ultimaLectura: CalculoMedidorDocument;
}

@Injectable()
export class CalculosMedidorService {
  private readonly logger = new Logger(CalculosMedidorService.name);

  constructor(
    @InjectModel(CalculoMedidor.name)
    private calculoMedidorModel: Model<CalculoMedidorDocument>,
    @InjectConnection() private readonly connection: Connection,
    private readonly inquilinosService: InquilinosService,
  ) {}

  /**
   * SPEC 17: the anterior of the stay's next reading (admin correction, else the last reading,
   * else the initial one) and whether the stay already has this month's reading.
   */
  async anteriorDeEstadia(
    estadia: EstadiaCarga,
    ahora = new Date(),
  ): Promise<AnteriorDeEstadia> {
    const [ultima, delMes] = await Promise.all([
      this.calculoMedidorModel
        .findOne({ inquilino: estadia.inquilino })
        .sort({ fechaRegistro: -1, _id: -1 })
        .select('medicionActual fechaRegistro')
        .lean<UltimaMedicion | null>(),
      this.calculoMedidorModel.exists(delMesDeEstadia(estadia, ahora)),
    ]);
    return {
      ...resolverAnterior(estadia.lecturaCorregida, ultima),
      yaCargoEsteMes: Boolean(delMes),
    };
  }

  /**
   * SPEC 17: saves a reading of the chain. The anterior, consumption, amount, date and month are
   * decided here; the body only gives the readings (the anterior only on the initial reading).
   */
  async registrar(
    estadia: EstadiaCarga,
    body: EntradaMedicion,
    fotos: {
      fotoAnterior?: MemoryUploadedFile;
      fotoActual?: MemoryUploadedFile;
    },
    ahora = new Date(),
  ): Promise<CalculoMedidorRespuesta> {
    const anterior = await this.anteriorDeEstadia(estadia, ahora);
    if (anterior.yaCargoEsteMes) throw new ConflictException(YA_CARGO_ESTE_MES);

    const medicion = calcularMedicion(anterior, body, {
      fotoAnterior: Boolean(fotos.fotoAnterior),
      fotoActual: Boolean(fotos.fotoActual),
    });

    // The correction is claimed before saving, so it is used once even if a later step fails.
    const correccion =
      anterior.origen === 'correccion' ? estadia.lecturaCorregida : null;
    if (
      correccion &&
      !(await this.inquilinosService.consumirLecturaCorregida(
        estadia.inquilino,
        correccion.fecha,
      ))
    ) {
      // Another upload of the stay took it at the same time.
      throw new ConflictException(YA_CARGO_ESTE_MES);
    }

    let calculo: CalculoMedidorRespuesta;
    try {
      calculo = await this.create(
        {
          nombre: estadia.nombre,
          apellido: estadia.apellido,
          dni: estadia.dni,
          habitacion: estadia.identificador,
          inquilino: estadia.inquilino,
          unidad: estadia.unidad,
          ...medicion,
          fechaRegistro: ahora,
          timestamp: ahora.getTime(),
          origenAnterior: anterior.origen,
          medicionPrevia: anterior.medicionPrevia,
          mes: mesArgentina(ahora),
        },
        // Only the initial reading keeps its own anterior photo.
        anterior.inicial ? fotos.fotoAnterior : undefined,
        fotos.fotoActual,
      );
    } catch (error) {
      if (correccion) await this.restaurarCorreccion(estadia, correccion);
      if (isDuplicateKeyOn(error, 'mes')) {
        throw new ConflictException(YA_CARGO_ESTE_MES);
      }
      throw error;
    }

    return calculo;
  }

  /** Best effort: if this fails too, the admin sets the correction again. */
  private async restaurarCorreccion(
    estadia: EstadiaCarga,
    correccion: LecturaCorregida,
  ): Promise<void> {
    try {
      await this.inquilinosService.restaurarLecturaCorregida(
        estadia.inquilino,
        correccion,
      );
    } catch (error) {
      this.logger.error('No se pudo restaurar la lectura corregida', error);
    }
  }

  private getBucket(): GridFSBucket {
    // Non-null assertion because connection.db is set when Mongoose is connected
    return new GridFSBucket(this.connection.db!, {
      bucketName: 'calculosMedidor',
    });
  }

  private async uploadToGridFS(
    buffer: Buffer,
    filename: string,
    contentType?: string,
  ): Promise<ObjectId> {
    const bucket = this.getBucket();
    return new Promise<ObjectId>((resolve, reject) => {
      const uploadStream = bucket.openUploadStream(filename, { contentType });
      uploadStream.on('error', reject);
      uploadStream.on('finish', () => {
        // El ID se obtiene del uploadStream, no del callback
        resolve(uploadStream.id);
      });
      uploadStream.end(buffer);
    });
  }

  /**
   * Comprime una imagen para reducir su tamaño
   * Convierte a JPEG y optimiza el tamaño manteniendo calidad aceptable
   */
  private async compressImage(
    buffer: Buffer,
    originalMimeType: string,
  ): Promise<{ buffer: Buffer; size: number; mimeType: string }> {
    try {
      const originalSize = buffer.length;
      this.logger.log(
        `Comprimiendo imagen. Tamaño original: ${(originalSize / 1024 / 1024).toFixed(2)} MB`,
      );

      // Comprimir imagen con sharp
      const compressedBuffer = await sharp(buffer)
        .rotate() // Auto-rotar basado en EXIF
        .resize(1920, 1920, {
          // Máximo 1920px en cualquier dimensión
          fit: 'inside',
          withoutEnlargement: true,
        })
        .jpeg({ quality: 80 }) // Convertir a JPEG con calidad 80%
        .toBuffer();

      const compressedSize = compressedBuffer.length;
      const reduction = ((1 - compressedSize / originalSize) * 100).toFixed(2);

      this.logger.log(
        `Imagen comprimida. Tamaño final: ${(compressedSize / 1024 / 1024).toFixed(2)} MB. Reducción: ${reduction}%`,
      );

      return {
        buffer: compressedBuffer,
        size: compressedSize,
        mimeType: 'image/jpeg',
      };
    } catch (error) {
      this.logger.error('Error al comprimir imagen, usando original', error);
      // Si falla la compresión, devolver el original
      return {
        buffer,
        size: buffer.length,
        mimeType: originalMimeType,
      };
    }
  }

  /**
   * Crea un nuevo cálculo de medidor con imágenes opcionales
   */
  async create(
    createCalculoMedidorDto: CreateCalculoMedidorDto,
    fotoAnterior?: MemoryUploadedFile,
    fotoActual?: MemoryUploadedFile,
  ): Promise<CalculoMedidorRespuesta> {
    let fotoAnteriorData: FotoMetadata | undefined = undefined;

    let fotoActualData: FotoMetadata | undefined = undefined;

    // Procesar foto anterior si existe
    let fotoAnteriorFileId: ObjectId | undefined;
    if (fotoAnterior) {
      // Comprimir imagen antes de subir
      const compressed = await this.compressImage(
        fotoAnterior.buffer,
        fotoAnterior.mimetype,
      );

      // Subir a GridFS y guardar solo metadatos en el documento
      fotoAnteriorFileId = await this.uploadToGridFS(
        compressed.buffer,
        fotoAnterior.originalname?.split(/\s+/).join('_') ||
          fotoAnterior.originalname,
        compressed.mimeType,
      );
      fotoAnteriorData = {
        filename:
          fotoAnterior.originalname?.split(/\s+/).join('_') ||
          fotoAnterior.originalname,
        mimeType: compressed.mimeType,
        size: compressed.size,
        data: undefined, // no almacenar el buffer en el doc
        uploadedAt: new Date(),
      };
    }

    // Procesar foto actual si existe
    let fotoActualFileId: ObjectId | undefined;
    if (fotoActual) {
      // Comprimir imagen antes de subir
      const compressed = await this.compressImage(
        fotoActual.buffer,
        fotoActual.mimetype,
      );

      // Subir a GridFS y guardar solo metadatos en el documento
      fotoActualFileId = await this.uploadToGridFS(
        compressed.buffer,
        fotoActual.originalname?.split(/\s+/).join('_') ||
          fotoActual.originalname,
        compressed.mimeType,
      );
      fotoActualData = {
        filename:
          fotoActual.originalname?.split(/\s+/).join('_') ||
          fotoActual.originalname,
        mimeType: compressed.mimeType,
        size: compressed.size,
        data: undefined,
        uploadedAt: new Date(),
      };
    }

    const created = new this.calculoMedidorModel({
      ...createCalculoMedidorDto,
      fotoAnteriorData,
      fotoActualData,
      fotoAnteriorFileId,
      fotoActualFileId,
    });

    await created.save();
    return this.transformCalculoWithImageUrls(created);
  }

  /**
   * Obtiene todos los cálculos ordenados por fecha de registro descendente
   */
  async findAll(): Promise<CalculoMedidorRespuesta[]> {
    const calculos = await this.calculoMedidorModel
      .find()
      .sort({ fechaRegistro: -1 });
    return calculos.map((calculo) =>
      this.transformCalculoWithImageUrls(calculo),
    );
  }

  /**
   * Busca cálculos por habitación
   */
  async findByHabitacion(
    habitacion: string,
  ): Promise<CalculoMedidorRespuesta[]> {
    const calculos = await this.calculoMedidorModel
      .find({ habitacion })
      .sort({ fechaRegistro: -1 });
    return calculos.map((calculo) =>
      this.transformCalculoWithImageUrls(calculo),
    );
  }

  /**
   * Busca cálculos por DNI
   */
  async findByDni(dni: string): Promise<CalculoMedidorRespuesta[]> {
    const calculos = await this.calculoMedidorModel
      .find({ dni })
      .sort({ fechaRegistro: -1 });
    return calculos.map((calculo) =>
      this.transformCalculoWithImageUrls(calculo),
    );
  }

  /**
   * Obtiene un cálculo por ID
   */
  async findOne(id: string): Promise<CalculoMedidorRespuesta | null> {
    const calculo = await this.calculoMedidorModel.findById(id);
    if (!calculo) {
      return null;
    }
    return this.transformCalculoWithImageUrls(calculo);
  }

  /**
   * Obtiene la imagen de la medición anterior
   */
  async getFotoAnteriorResource(
    id: string,
  ): Promise<
    | { type: 'gridfs'; stream: NodeJS.ReadableStream; mimeType: string }
    | { type: 'buffer'; data: Buffer; mimeType: string }
    | null
  > {
    const calculo = await this.calculoMedidorModel.findById(id);
    if (!calculo) return null;

    // Si existe archivo en GridFS
    if (calculo.fotoAnteriorFileId) {
      const bucket = this.getBucket();
      const stream = bucket.openDownloadStream(
        new ObjectId(calculo.fotoAnteriorFileId),
      );
      const mime =
        calculo.fotoAnteriorData?.mimeType || 'application/octet-stream';
      return { type: 'gridfs', stream, mimeType: mime };
    }

    // Fallback a buffer embebido (compatibilidad)
    if (calculo.fotoAnteriorData?.data) {
      return {
        type: 'buffer',
        data: calculo.fotoAnteriorData.data,
        mimeType: calculo.fotoAnteriorData.mimeType,
      };
    }
    // SPEC 17: a chained reading has no anterior photo of its own; its evidence is the current
    // photo of the previous reading.
    if (calculo.medicionPrevia) {
      return this.getFotoActualResource(calculo.medicionPrevia.toString());
    }
    return null;
  }

  /**
   * Obtiene la imagen de la medición actual
   */
  async getFotoActualResource(
    id: string,
  ): Promise<
    | { type: 'gridfs'; stream: NodeJS.ReadableStream; mimeType: string }
    | { type: 'buffer'; data: Buffer; mimeType: string }
    | null
  > {
    const calculo = await this.calculoMedidorModel.findById(id);
    if (!calculo) return null;

    if (calculo.fotoActualFileId) {
      const bucket = this.getBucket();
      const stream = bucket.openDownloadStream(
        new ObjectId(calculo.fotoActualFileId),
      );
      const mime =
        calculo.fotoActualData?.mimeType || 'application/octet-stream';
      return { type: 'gridfs', stream, mimeType: mime };
    }

    if (calculo.fotoActualData?.data) {
      return {
        type: 'buffer',
        data: calculo.fotoActualData.data,
        mimeType: calculo.fotoActualData.mimeType,
      };
    }
    return null;
  }

  /**
   * SPEC 18: deletes a reading for good, with its own photos. The next reading of the chain that
   * uses its current photo as anterior (`medicionPrevia`) keeps that photo as its own anterior one.
   * The later readings keep their anterior, consumption and amount.
   */
  async borrar(id: string): Promise<void> {
    const calculo = await this.calculoMedidorModel
      .findById(id)
      .select('fotoAnteriorFileId fotoActualFileId fotoActualData')
      .lean<MedicionABorrar | null>();
    if (!calculo) throw new NotFoundException(MEDICION_NO_ENCONTRADA);

    // Before the document goes away, so the next reading never points to a missing one.
    const traspaso: Record<string, unknown> = { medicionPrevia: null };
    if (calculo.fotoActualFileId) {
      traspaso.fotoAnteriorFileId = calculo.fotoActualFileId;
    }
    if (calculo.fotoActualData) {
      traspaso.fotoAnteriorData = calculo.fotoActualData;
    }
    await this.calculoMedidorModel.updateOne(
      { medicionPrevia: calculo._id },
      { $set: traspaso },
    );

    await this.calculoMedidorModel.deleteOne({ _id: calculo._id });

    for (const fileId of [
      calculo.fotoAnteriorFileId,
      calculo.fotoActualFileId,
    ]) {
      if (fileId) await this.borrarArchivo(fileId);
    }
  }

  /**
   * Whether another reading still uses the file (a handed-over photo). Checked against the stored
   * data, not against this call's hand-over, so a retry or a concurrent delete never removes it.
   */
  private async archivoEnUso(fileId: Types.ObjectId): Promise<boolean> {
    const uso = await this.calculoMedidorModel.exists({
      $or: [{ fotoAnteriorFileId: fileId }, { fotoActualFileId: fileId }],
    });
    return Boolean(uso);
  }

  /**
   * Best effort: the document is already gone, so a failure only leaves a logged orphan file. A file
   * another reading still uses is kept.
   */
  private async borrarArchivo(fileId: Types.ObjectId): Promise<void> {
    try {
      if (await this.archivoEnUso(fileId)) return;
      await this.getBucket().delete(fileId);
    } catch (error) {
      // Already gone: nothing left to delete.
      if (
        error instanceof Error &&
        error.message.startsWith('File not found')
      ) {
        return;
      }
      this.logger.error(
        `No se pudo borrar la foto ${fileId.toString()} del bucket calculosMedidor`,
        error,
      );
    }
  }

  /**
   * Transforma el documento agregando URLs para las imágenes
   */
  private transformCalculoWithImageUrls(
    calculo: CalculoMedidorDocument,
  ): CalculoMedidorRespuesta {
    const calculoObj = calculo.toObject<CalculoMedidorRespuesta>();

    // Eliminar los buffers de datos de la respuesta para aliviar payload
    const transformed = { ...calculoObj };

    if (transformed.fotoAnteriorData) {
      delete transformed.fotoAnteriorData.data;
      transformed.fotoAnteriorUrl = `/api/calculos-medidor/${String(calculo._id)}/foto-anterior`;
    } else if (transformed.medicionPrevia) {
      // SPEC 17: a chained reading's anterior photo is the previous reading's current photo.
      transformed.fotoAnteriorUrl = `/api/calculos-medidor/${String(calculo._id)}/foto-anterior`;
    }

    if (transformed.fotoActualData) {
      delete transformed.fotoActualData.data;
      transformed.fotoActualUrl = `/api/calculos-medidor/${String(calculo._id)}/foto-actual`;
    }

    return transformed;
  }

  /**
   * Obtiene estadísticas de consumo por habitación
   */
  async getEstadisticasByHabitacion(
    habitacion: string,
  ): Promise<EstadisticasConsumo | null> {
    const calculos = await this.calculoMedidorModel
      .find({ habitacion })
      .sort({ fechaRegistro: -1 });

    if (calculos.length === 0) {
      return null;
    }

    const totalConsumo = calculos.reduce(
      (sum, calc) => sum + calc.consumoCalculado,
      0,
    );
    const totalMonto = calculos.reduce((sum, calc) => sum + calc.montoTotal, 0);
    const promedioConsumo = totalConsumo / calculos.length;
    const promedioMonto = totalMonto / calculos.length;

    return {
      habitacion,
      totalRegistros: calculos.length,
      totalConsumo,
      totalMonto,
      promedioConsumo,
      promedioMonto,
      ultimaLectura: calculos[0],
    };
  }
}
