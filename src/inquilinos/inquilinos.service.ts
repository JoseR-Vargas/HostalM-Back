import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import { isDuplicateKeyOn } from '../common/mongo-errors';
import { Sede } from '../sedes/schemas/sede.schema';
import { Unidad } from '../sedes/schemas/unidad.schema';
import {
  CreateInquilinoDto,
  LiberarInquilinoDto,
  UpdateInquilinoDto,
} from './dto/inquilino.dto';
import { fechaToDate, hoy } from './fechas';
import {
  Inquilino,
  normalizarDni,
  UNIDAD_INDEX_FILTER,
  UNIDAD_INDEX_NAME,
} from './schemas/inquilino.schema';

const INDICE_UNIDAD_ANTERIOR = 'unidad_1';
/** Mongo error code when the collection does not exist yet. */
const NAMESPACE_NOT_FOUND = 26;

const ESTADIA_TERMINADA = 'La estadía ya terminó';
const EMAILS_IGUALES = 'El segundo correo debe ser distinto del primero';

export type InquilinoVigente = Inquilino & { _id: Types.ObjectId };

const normalizarEmail = (email: string) => email.trim().toLowerCase();

/** `''` or a missing second email means "none". */
const normalizarEmail2 = (email2?: string) =>
  email2 && email2.trim() ? normalizarEmail(email2) : undefined;

function checkDni(dni: string): string {
  const normalizado = normalizarDni(dni);
  if (!normalizado) throw new BadRequestException('El DNI no es válido');
  return normalizado;
}

function checkEmails(email: string, email2?: string): void {
  if (email2 && email2 === email) throw new BadRequestException(EMAILS_IGUALES);
}

/** Translates the partial unique indexes into the 409 messages of the spec. */
function conflictFrom(error: unknown): unknown {
  if (isDuplicateKeyOn(error, 'unidad')) {
    return new ConflictException('La unidad ya tiene un inquilino');
  }
  if (isDuplicateKeyOn(error, 'dniNormalizado')) {
    return new ConflictException('Ya hay un inquilino vigente con ese DNI');
  }
  return error;
}

@Injectable()
export class InquilinosService {
  private readonly logger = new Logger(InquilinosService.name);

  constructor(
    @InjectModel(Inquilino.name)
    private readonly inquilinoModel: Model<Inquilino>,
    @InjectModel(Unidad.name) private readonly unidadModel: Model<Unidad>,
    @InjectModel(Sede.name) private readonly sedeModel: Model<Sede>,
  ) {}

  async crear(unidadId: string, dto: CreateInquilinoDto) {
    const unidad = await this.unidadModel.findById(unidadId);
    if (!unidad) throw new NotFoundException('Unidad no encontrada');
    const sede = await this.sedeModel.findById(unidad.sede);
    if (!sede?.activa) throw new ConflictException('La sede está inactiva');
    if (!unidad.activa) throw new ConflictException('La unidad está inactiva');

    const email = normalizarEmail(dto.email);
    const email2 = normalizarEmail2(dto.email2);
    checkEmails(email, email2);

    try {
      return await this.inquilinoModel.create({
        nombre: dto.nombre.trim(),
        apellido: dto.apellido.trim(),
        dni: dto.dni.trim(),
        dniNormalizado: checkDni(dto.dni),
        email,
        email2,
        sede: unidad.sede,
        unidad: unidadId,
        fechaEntrada: fechaToDate(dto.fechaEntrada ?? hoy()),
        fechaSalida: null,
      });
    } catch (error) {
      throw conflictFrom(error);
    }
  }

  async actualizar(id: string, dto: UpdateInquilinoDto) {
    const inquilino = await this.vigente(id);

    if (dto.nombre !== undefined) inquilino.nombre = dto.nombre.trim();
    if (dto.apellido !== undefined) inquilino.apellido = dto.apellido.trim();
    if (dto.dni !== undefined) {
      inquilino.dniNormalizado = checkDni(dto.dni);
      inquilino.dni = dto.dni.trim();
    }
    if (dto.email !== undefined) inquilino.email = normalizarEmail(dto.email);
    if (dto.email2 !== undefined) {
      inquilino.email2 = normalizarEmail2(dto.email2);
    }
    if (dto.fechaEntrada !== undefined) {
      inquilino.fechaEntrada = fechaToDate(dto.fechaEntrada);
    }
    checkEmails(inquilino.email, inquilino.email2);

    try {
      return await inquilino.save();
    } catch (error) {
      throw conflictFrom(error);
    }
  }

  async liberar(id: string, dto: LiberarInquilinoDto) {
    const inquilino = await this.vigente(id);
    const fechaSalida = fechaToDate(dto.fechaSalida ?? hoy());
    if (fechaSalida < inquilino.fechaEntrada) {
      throw new BadRequestException(
        'La fecha de salida no puede ser anterior a la de entrada',
      );
    }
    inquilino.fechaSalida = fechaSalida;
    return inquilino.save();
  }

  /** Current stays (one per occupied unit). */
  vigentes(): Promise<InquilinoVigente[]> {
    return this.inquilinoModel
      .find({ fechaSalida: null })
      .lean<InquilinoVigente[]>();
  }

  async unidadOcupada(unidadId: string): Promise<boolean> {
    return Boolean(
      await this.inquilinoModel.exists({ unidad: unidadId, fechaSalida: null }),
    );
  }

  async sedeOcupada(sedeId: string): Promise<boolean> {
    const unidades = await this.unidadModel
      .find({ sede: sedeId })
      .distinct('_id');
    return Boolean(
      await this.inquilinoModel.exists({
        unidad: { $in: unidades },
        fechaSalida: null,
      }),
    );
  }

  /**
   * Startup migration for SPEC 05, safe to run on every boot:
   * - Stays created before SPEC 05 have no `sede`: it is copied from their unit.
   * - The unit index `unidad_1` also covered pending stays (unit `null`); it is replaced by
   *   `unidad_vigente_1`, created first so the unit stays protected.
   */
  async migrarSedeEIndiceDeInquilinos(): Promise<{
    sedesCompletadas: number;
    indiceReemplazado: boolean;
  }> {
    const coleccion = this.inquilinoModel.collection;
    let sedesCompletadas = 0;

    const unidadesSinSede = (await coleccion.distinct('unidad', {
      sede: { $exists: false },
      unidad: { $type: 'objectId' },
    })) as Types.ObjectId[];
    if (unidadesSinSede.length > 0) {
      const unidades = await this.unidadModel.collection
        .find({ _id: { $in: unidadesSinSede } }, { projection: { sede: 1 } })
        .toArray();
      for (const unidad of unidades) {
        // `_bsontype` instead of instanceof: the driver and mongoose may load different bson copies.
        if ((unidad.sede as { _bsontype?: string })?._bsontype !== 'ObjectId') {
          continue;
        }
        const { modifiedCount } = await coleccion.updateMany(
          { sede: { $exists: false }, unidad: unidad._id },
          { $set: { sede: unidad.sede } },
        );
        sedesCompletadas += modifiedCount;
      }
    }

    let nombres: string[] = [];
    try {
      nombres = (await coleccion.indexes()).map((index) => String(index.name));
    } catch (error) {
      if ((error as { code?: unknown }).code !== NAMESPACE_NOT_FOUND)
        throw error;
    }
    if (!nombres.includes(UNIDAD_INDEX_NAME)) {
      await coleccion.createIndex(
        { unidad: 1 },
        {
          name: UNIDAD_INDEX_NAME,
          unique: true,
          partialFilterExpression: UNIDAD_INDEX_FILTER,
        },
      );
    }
    const indiceReemplazado = nombres.includes(INDICE_UNIDAD_ANTERIOR);
    if (indiceReemplazado) await coleccion.dropIndex(INDICE_UNIDAD_ANTERIOR);

    if (sedesCompletadas > 0 || indiceReemplazado) {
      this.logger.log(
        `Inquilinos migrados: ${sedesCompletadas} con sede, índice de unidad ${indiceReemplazado ? 'reemplazado' : 'sin cambios'}`,
      );
    }
    return { sedesCompletadas, indiceReemplazado };
  }

  private async vigente(id: string) {
    const inquilino = await this.inquilinoModel.findById(id);
    if (!inquilino) throw new NotFoundException('Inquilino no encontrado');
    if (inquilino.fechaSalida) throw new ConflictException(ESTADIA_TERMINADA);
    return inquilino;
  }
}
