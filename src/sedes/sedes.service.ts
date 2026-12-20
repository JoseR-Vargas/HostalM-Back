import {
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model, Types } from 'mongoose';
import {
  CreateSedeDto,
  CreateUnidadDto,
  UpdateSedeDto,
  UpdateUnidadDto,
} from './dto/sede.dto';
import { normalizarNombreSede, Sede } from './schemas/sede.schema';
import {
  etiquetaUnidad,
  normalizarIdentificador,
  TIPOS_UNIDAD,
  TipoUnidad,
  Unidad,
} from './schemas/unidad.schema';

export const SEDE_PRINCIPAL_NOMBRE = 'Hostal Mayelewoo';
export const DIRECCION_PENDIENTE = 'Dirección pendiente';
const SEDE_DUPLICADA = 'Ya existe una sede con ese nombre';

type LeanSede = Sede & { _id: Types.ObjectId };
type LeanUnidad = Unidad & { _id: Types.ObjectId };
export type SedeConUnidades = LeanSede & { unidades: LeanUnidad[] };

function isDuplicateKey(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 11000
  );
}

const compareText = (a: string, b: string) =>
  a.localeCompare(b, 'es', { numeric: true, sensitivity: 'base' });

/** Habitación before Apartamento, then by identifier ("2" before "10"). */
function compareUnidades(a: LeanUnidad, b: LeanUnidad): number {
  const byTipo = TIPOS_UNIDAD.indexOf(a.tipo) - TIPOS_UNIDAD.indexOf(b.tipo);
  return byTipo || compareText(a.identificador, b.identificador);
}

/** Principal sede first, the rest by name. */
function compareSedes(a: LeanSede, b: LeanSede): number {
  if (a.principal !== b.principal) return a.principal ? -1 : 1;
  return compareText(a.nombre, b.nombre);
}

@Injectable()
export class SedesService {
  private readonly logger = new Logger(SedesService.name);

  constructor(
    @InjectModel(Sede.name) private readonly sedeModel: Model<Sede>,
    @InjectModel(Unidad.name) private readonly unidadModel: Model<Unidad>,
    private readonly config: ConfigService,
  ) {}

  async listar(): Promise<SedeConUnidades[]> {
    const [sedes, unidades] = await Promise.all([
      this.sedeModel.find().lean<LeanSede[]>(),
      this.unidadModel.find().lean<LeanUnidad[]>(),
    ]);

    const porSede = new Map<string, LeanUnidad[]>();
    for (const unidad of unidades) {
      const key = String(unidad.sede);
      porSede.set(key, [...(porSede.get(key) ?? []), unidad]);
    }

    return [...sedes].sort(compareSedes).map((sede) => ({
      ...sede,
      unidades: (porSede.get(String(sede._id)) ?? []).sort(compareUnidades),
    }));
  }

  async crearSede(dto: CreateSedeDto) {
    const nombre = dto.nombre.trim();
    try {
      return await this.sedeModel.create({
        nombre,
        nombreNormalizado: normalizarNombreSede(nombre),
        direccion: dto.direccion.trim(),
      });
    } catch (error) {
      if (isDuplicateKey(error)) throw new ConflictException(SEDE_DUPLICADA);
      throw error;
    }
  }

  async actualizarSede(id: string, dto: UpdateSedeDto) {
    const sede = await this.sedeModel.findById(id);
    if (!sede) throw new NotFoundException('Sede no encontrada');

    if (dto.nombre !== undefined) {
      sede.nombre = dto.nombre.trim();
      sede.nombreNormalizado = normalizarNombreSede(dto.nombre);
    }
    if (dto.direccion !== undefined) sede.direccion = dto.direccion.trim();
    if (dto.activa !== undefined) sede.activa = dto.activa;

    try {
      return await sede.save();
    } catch (error) {
      if (isDuplicateKey(error)) throw new ConflictException(SEDE_DUPLICADA);
      throw error;
    }
  }

  async crearUnidad(sedeId: string, dto: CreateUnidadDto) {
    const sede = await this.sedeModel.findById(sedeId);
    if (!sede) throw new NotFoundException('Sede no encontrada');
    if (!sede.activa) throw new ConflictException('La sede está inactiva');

    const identificador = dto.identificador.trim();
    try {
      return await this.unidadModel.create({
        sede: sedeId,
        tipo: dto.tipo,
        identificador,
        identificadorNormalizado: normalizarIdentificador(identificador),
      });
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw this.unidadDuplicada(dto.tipo, identificador);
      }
      throw error;
    }
  }

  async actualizarUnidad(id: string, dto: UpdateUnidadDto) {
    const unidad = await this.unidadModel.findById(id);
    if (!unidad) throw new NotFoundException('Unidad no encontrada');

    if (dto.tipo !== undefined) unidad.tipo = dto.tipo;
    if (dto.identificador !== undefined) {
      unidad.identificador = dto.identificador.trim();
      unidad.identificadorNormalizado = normalizarIdentificador(
        dto.identificador,
      );
    }
    if (dto.activa !== undefined) unidad.activa = dto.activa;

    try {
      return await unidad.save();
    } catch (error) {
      if (isDuplicateKey(error)) {
        throw this.unidadDuplicada(unidad.tipo, unidad.identificador);
      }
      throw error;
    }
  }

  /**
   * Units created before the schema fix stored `sede` as text. Converts those values to ObjectId in
   * place (raw collection, so mongoose casting does not hide them). Running it again changes nothing.
   * Returns how many units were converted.
   */
  async migrarSedeDeUnidades(): Promise<number> {
    const { modifiedCount } = await this.unidadModel.collection.updateMany(
      // Only valid 24-hex ids: a malformed value would make $toObjectId throw and abort startup.
      { sede: { $type: 'string', $regex: /^[0-9a-fA-F]{24}$/ } },
      [{ $set: { sede: { $toObjectId: '$sede' } } }],
    );
    if (modifiedCount > 0) {
      this.logger.log(`Unidades migradas a ObjectId: ${modifiedCount}`);
    }
    return modifiedCount;
  }

  /** Creates Hostal Mayelewoo once; a renamed principal sede is not recreated. */
  async asegurarSedePrincipal(): Promise<void> {
    const existente = await this.sedeModel.findOne({ principal: true });
    if (existente) return;

    const direccion =
      this.config.get<string>('SEDE_PRINCIPAL_DIRECCION')?.trim() ||
      DIRECCION_PENDIENTE;

    try {
      await this.sedeModel.create({
        nombre: SEDE_PRINCIPAL_NOMBRE,
        nombreNormalizado: normalizarNombreSede(SEDE_PRINCIPAL_NOMBRE),
        direccion,
        principal: true,
        activa: true,
      });
      this.logger.log(`Sede principal creada: ${SEDE_PRINCIPAL_NOMBRE}`);
    } catch (error) {
      // Another instance booting at the same time created it first: nothing to do.
      if (isDuplicateKey(error)) return;
      throw error;
    }
  }

  private unidadDuplicada(tipo: TipoUnidad, identificador: string) {
    const etiqueta = etiquetaUnidad({
      tipo,
      identificador: normalizarIdentificador(identificador),
    });
    return new ConflictException(`Ya existe ${etiqueta} en esta sede`);
  }
}
