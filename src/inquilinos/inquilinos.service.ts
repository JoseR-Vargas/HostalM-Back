import {
  BadRequestException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { randomInt } from 'crypto';
import { Model, Types } from 'mongoose';
import { User } from '../auth/schemas/user.schema';
import { CalculoMedidor } from '../calculos-medidor/schemas/calculo-medidor.schema';
import {
  borrarComprobante,
  leerComprobante,
} from '../comprobantes/comprobantes.storage';
import { ComprobanteEnviado } from '../comprobantes/schemas/comprobante-enviado.schema';
import { isDuplicateKeyOn } from '../common/mongo-errors';
import { ParseObjectIdPipe } from '../sedes/parse-object-id.pipe';
import { Sede } from '../sedes/schemas/sede.schema';
import {
  TIPOS_UNIDAD,
  TipoUnidad,
  Unidad,
} from '../sedes/schemas/unidad.schema';
import { Voucher } from '../vouchers/schemas/voucher.schema';
import {
  CreateInquilinoDto,
  LiberarInquilinoDto,
  UpdateInquilinoDto,
} from './dto/inquilino.dto';
import {
  borrarContrato,
  guardarContrato,
  leerContrato,
  nombreContrato,
} from './contratos.storage';
import { dateToFecha, fechaToDate, hoy } from './fechas';
import {
  ContratoResumen,
  contratoResumen,
  Inquilino,
  LecturaCorregida,
  normalizarDni,
  UNIDAD_INDEX_FILTER,
  UNIDAD_INDEX_NAME,
} from './schemas/inquilino.schema';

const INDICE_UNIDAD_ANTERIOR = 'unidad_1';
/** Mongo error code when the collection does not exist yet. */
const NAMESPACE_NOT_FOUND = 26;

const ESTADIA_TERMINADA = 'La estadía ya terminó';
const EMAILS_IGUALES = 'El segundo correo debe ser distinto del primero';
const SEDE_NO_ENCONTRADA = 'Sede no encontrada';
const UNIDAD_NO_ENCONTRADA = 'Unidad no encontrada';
const UNIDAD_DE_OTRA_SEDE = 'La unidad no pertenece a la sede';
export const CUENTA_CON_ESE_DNI = 'Ya hay una cuenta con ese DNI';
const SIN_CUENTA = 'El inquilino no tiene cuenta';
const CUENTA_CON_ESE_CORREO = 'Ya hay una cuenta con ese correo';
const SIN_UNIDAD_PARA_CARGAR = 'Necesitás una unidad asignada para cargar';
const VENCIMIENTO_ANTERIOR =
  'El vencimiento del contrato debe ser posterior a la fecha de registro';
const SIN_CONTRATO = 'Todavía no hay contrato cargado';

/** A contract ready to send (SPEC 17). */
export interface ContratoPdf {
  pdf: Buffer;
  nombre: string;
}

/** Length of the reason of a meter-reading correction (SPEC 17). */
const MIN_MOTIVO = 3;
const MAX_MOTIVO = 200;

/** Temporary passwords: no look-alike characters (0/O, 1/l/I). */
const PASSWORD_ALFABETO =
  'ABCDEFGHJKMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789';
const PASSWORD_TEMPORAL_LARGO = 10;

export type InquilinoVigente = Inquilino & { _id: Types.ObjectId };
export type EstadoInquilino = 'pendiente' | 'confirmado';

type LeanSede = Sede & { _id: Types.ObjectId };
type LeanUnidad = Unidad & { _id: Types.ObjectId };

export interface SedeResumen {
  _id: Types.ObjectId;
  nombre: string;
}
export interface UnidadResumen {
  _id: Types.ObjectId;
  tipo: TipoUnidad;
  identificador: string;
}

/** One row of GET /api/inquilinos. */
export interface InquilinoListado {
  _id: Types.ObjectId;
  nombre: string;
  apellido: string;
  dni: string;
  email: string;
  email2: string | null;
  fechaEntrada: Date;
  sede: SedeResumen | null;
  unidad: UnidadResumen | null;
  estado: EstadoInquilino;
  tieneCuenta: boolean;
  /** SPEC 17: `YYYY-MM-DD` or `null`. */
  fechaVencimientoContrato: string | null;
  contrato: ContratoResumen | null;
}

/** Who uploads a meter reading or a voucher: the JWT payload. */
export interface UsuarioCarga {
  sub: string;
  role?: string;
}

/** The stay an upload belongs to (SPEC 08): references plus the identity texts it stores. */
export interface EstadiaCarga {
  inquilino: Types.ObjectId;
  unidad: Types.ObjectId;
  nombre: string;
  apellido: string;
  dni: string;
  email: string;
  identificador: string;
  /** SPEC 17: the admin correction the next reading uses as its anterior. */
  lecturaCorregida: LecturaCorregida | null;
}

/** Result of DELETE /api/inquilinos/:id. */
export interface BorradoInquilino {
  estadiasBorradas: number;
  cuentaBorrada: boolean;
}

/**
 * One row of the tenant's meter-reading history (SPEC 16). SPEC 18: only when it was uploaded; no
 * readings, consumption or amount.
 */
export interface MedicionDeEstadia {
  _id: Types.ObjectId;
  fechaRegistro: Date;
}

/** One row of the tenant's voucher history (SPEC 16). */
export interface VoucherDeEstadia {
  _id: Types.ObjectId;
  timestamp: Date;
  monto: number;
  ref4?: string;
  estado: string;
}

/** One row of the tenant's sent receipts (SPEC 19). */
export interface ReciboDeEstadia {
  _id: Types.ObjectId;
  periodo: string;
  enviadoEn: Date;
}

export interface CargasDeEstadia {
  mediciones: MedicionDeEstadia[];
  vouchers: VoucherDeEstadia[];
  /** SPEC 19: rent receipts (`tipo: 'pago'`). */
  recibosAlquiler: ReciboDeEstadia[];
  /** SPEC 19: services receipts (`tipo: 'servicios'`). */
  recibosServicios: ReciboDeEstadia[];
}

const RECIBO_NO_ENCONTRADO = 'Recibo no encontrado';
const OBJECT_ID = /^[0-9a-fA-F]{24}$/;

/** How many records of each kind the tenant's history shows. */
const CARGAS_POR_LISTA = 10;

/** The tenant's own view (GET /api/auth/inquilinos/me). */
export interface PerfilInquilino {
  nombre: string;
  apellido: string;
  dni: string;
  email: string;
  estado: EstadoInquilino | 'sin_estadia';
  sede: SedeResumen | null;
  unidad: UnidadResumen | null;
  fechaEntrada: string | null;
  /** SPEC 17: `YYYY-MM-DD` or `null`. */
  fechaVencimientoContrato: string | null;
  contrato: ContratoResumen | null;
}

/** A stay created with its sede: pending without `unidadId`, confirmed with it. */
export interface DatosEstadia {
  nombre: string;
  apellido: string;
  dni: string;
  email: string;
  email2?: string;
  sedeId: string;
  unidadId?: string;
  fechaEntrada?: string;
}

const sedeResumen = (sede?: LeanSede | null): SedeResumen | null =>
  sede ? { _id: sede._id, nombre: sede.nombre } : null;

/**
 * Listing order: rooms, then apartments, each by numeric identifier
 * ("2" before "10"); stays without a unit go last.
 */
const compararUnidades = (
  a: UnidadResumen | null,
  b: UnidadResumen | null,
): number => {
  if (!a || !b) return (a ? 0 : 1) - (b ? 0 : 1);
  const porTipo = TIPOS_UNIDAD.indexOf(a.tipo) - TIPOS_UNIDAD.indexOf(b.tipo);
  return (
    porTipo ||
    a.identificador.localeCompare(b.identificador, 'es', { numeric: true })
  );
};

const unidadResumen = (unidad?: LeanUnidad | null): UnidadResumen | null =>
  unidad
    ? {
        _id: unidad._id,
        tipo: unidad.tipo,
        identificador: unidad.identificador,
      }
    : null;

const fechaOpcional = (date?: Date | null): string | null =>
  date ? dateToFecha(date) : null;

const cuentaKey = (dniNormalizado: string, email: string) =>
  `${dniNormalizado}|${email}`;

function generarPasswordTemporal(): string {
  let password = '';
  for (let i = 0; i < PASSWORD_TEMPORAL_LARGO; i++) {
    password += PASSWORD_ALFABETO[randomInt(PASSWORD_ALFABETO.length)];
  }
  return password;
}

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

/** SPEC 17: the contract expiry, when set, is strictly later than the registration date. */
function checkVencimiento(
  fechaEntrada: Date,
  fechaVencimientoContrato?: Date | null,
): void {
  if (fechaVencimientoContrato && fechaVencimientoContrato <= fechaEntrada) {
    throw new BadRequestException(VENCIMIENTO_ANTERIOR);
  }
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
    @InjectModel(User.name) private readonly userModel: Model<User>,
    @InjectModel(Voucher.name) private readonly voucherModel: Model<Voucher>,
    @InjectModel(CalculoMedidor.name)
    private readonly calculoModel: Model<CalculoMedidor>,
    @InjectModel(ComprobanteEnviado.name)
    private readonly comprobanteModel: Model<ComprobanteEnviado>,
  ) {}

  async crearEnSede(dto: DatosEstadia) {
    await this.sedeActiva(dto.sedeId);
    if (dto.unidadId) await this.unidadActivaDeSede(dto.unidadId, dto.sedeId);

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
        sede: dto.sedeId,
        unidad: dto.unidadId ?? null,
        fechaEntrada: fechaToDate(dto.fechaEntrada ?? hoy()),
        fechaSalida: null,
      });
    } catch (error) {
      throw conflictFrom(error);
    }
  }

  /** Removes a stay created a moment ago (used to undo a registration whose account failed). */
  async eliminar(id: Types.ObjectId | string): Promise<void> {
    await this.inquilinoModel.deleteOne({ _id: id });
  }

  /** The current stay of a DNI (already normalized), if any. */
  vigentePorDni(dniNormalizado: string) {
    return this.inquilinoModel
      .findOne({ dniNormalizado, fechaSalida: null })
      .lean<InquilinoVigente | null>();
  }

  async listar(estado?: EstadoInquilino): Promise<InquilinoListado[]> {
    const filtro: Record<string, unknown> = { fechaSalida: null };
    if (estado === 'pendiente') filtro.unidad = null;
    if (estado === 'confirmado') filtro.unidad = { $ne: null };

    const estadias = await this.inquilinoModel
      .find(filtro)
      .sort({ fechaEntrada: -1 })
      .lean<InquilinoVigente[]>();
    const [sedes, unidades, cuentas] = await Promise.all([
      this.sedeModel
        .find({ _id: { $in: estadias.map((e) => e.sede).filter(Boolean) } })
        .lean<LeanSede[]>(),
      this.unidadModel
        .find({ _id: { $in: estadias.map((e) => e.unidad).filter(Boolean) } })
        .lean<LeanUnidad[]>(),
      this.userModel
        .find({
          role: 'inquilino',
          dniNormalizado: { $in: estadias.map((e) => e.dniNormalizado) },
        })
        .lean<{ dniNormalizado: string; email: string }[]>(),
    ]);
    const sedePorId = new Map(sedes.map((sede) => [String(sede._id), sede]));
    const unidadPorId = new Map(unidades.map((u) => [String(u._id), u]));
    // An account is linked to a stay only when both the DNI and the email match.
    const vinculadas = new Set(
      cuentas.map((c) => cuentaKey(c.dniNormalizado, c.email)),
    );

    const listado: InquilinoListado[] = estadias.map((e) => ({
      _id: e._id,
      nombre: e.nombre,
      apellido: e.apellido,
      dni: e.dni,
      email: e.email,
      email2: e.email2 ?? null,
      fechaEntrada: e.fechaEntrada,
      sede: sedeResumen(e.sede ? sedePorId.get(String(e.sede)) : null),
      unidad: unidadResumen(
        e.unidad ? unidadPorId.get(String(e.unidad)) : null,
      ),
      estado: e.unidad ? 'confirmado' : 'pendiente',
      tieneCuenta: vinculadas.has(cuentaKey(e.dniNormalizado, e.email)),
      fechaVencimientoContrato: fechaOpcional(e.fechaVencimientoContrato),
      contrato: contratoResumen(e.contrato),
    }));
    // Stable sort: ties keep the newest-entry-first order of the query.
    return listado.sort((a, b) => compararUnidades(a.unidad, b.unidad));
  }

  /** The tenant's view: its current stay or, without one, the names of its last stay. */
  async perfilPorDni(
    dniNormalizado: string,
    email: string,
  ): Promise<PerfilInquilino> {
    // Both the DNI and the email: knowing someone's DNI never shows their stay.
    const vigente = await this.inquilinoModel
      .findOne({ dniNormalizado, email, fechaSalida: null })
      .lean<InquilinoVigente | null>();
    if (!vigente) {
      const ultima = await this.inquilinoModel
        .findOne({ dniNormalizado, email })
        .sort({ fechaEntrada: -1, createdAt: -1 })
        .lean<InquilinoVigente | null>();
      return {
        nombre: ultima?.nombre ?? '',
        apellido: ultima?.apellido ?? '',
        dni: ultima?.dni ?? dniNormalizado,
        email,
        estado: 'sin_estadia',
        sede: null,
        unidad: null,
        fechaEntrada: null,
        fechaVencimientoContrato: null,
        contrato: null,
      };
    }

    const [sede, unidad] = await Promise.all([
      vigente.sede
        ? this.sedeModel.findById(vigente.sede).lean<LeanSede | null>()
        : null,
      vigente.unidad
        ? this.unidadModel.findById(vigente.unidad).lean<LeanUnidad | null>()
        : null,
    ]);
    return {
      nombre: vigente.nombre,
      apellido: vigente.apellido,
      dni: vigente.dni,
      email,
      estado: vigente.unidad ? 'confirmado' : 'pendiente',
      sede: sedeResumen(sede),
      unidad: unidadResumen(unidad),
      fechaEntrada: dateToFecha(vigente.fechaEntrada),
      fechaVencimientoContrato: fechaOpcional(vigente.fechaVencimientoContrato),
      contrato: contratoResumen(vigente.contrato),
    };
  }

  /**
   * The newest meter readings and vouchers linked to the current confirmed stay (SPEC 16), found
   * like the profile (DNI and email). Only rows with the `inquilino` reference of SPEC 08; no photos.
   */
  async cargasDeEstadia(
    dniNormalizado: string,
    email: string,
  ): Promise<CargasDeEstadia> {
    const vacio: CargasDeEstadia = {
      mediciones: [],
      vouchers: [],
      recibosAlquiler: [],
      recibosServicios: [],
    };
    // Mongoose drops empty filter keys; never search by an empty DNI.
    if (!dniNormalizado) return vacio;
    const vigente = await this.inquilinoModel
      .findOne({ dniNormalizado, email, fechaSalida: null })
      .lean<InquilinoVigente | null>();
    if (!vigente?.unidad) return vacio;

    const [mediciones, vouchers, recibosAlquiler, recibosServicios] =
      await Promise.all([
        this.calculoModel
          .find({ inquilino: vigente._id })
          .select('fechaRegistro')
          .sort({ fechaRegistro: -1, _id: -1 })
          .limit(CARGAS_POR_LISTA)
          .lean<MedicionDeEstadia[]>(),
        this.voucherModel
          .find({ inquilino: vigente._id })
          .select('timestamp monto ref4 estado')
          .sort({ timestamp: -1, _id: -1 })
          .limit(CARGAS_POR_LISTA)
          .lean<VoucherDeEstadia[]>(),
        this.recibosDeEstadia(vigente._id, 'pago'),
        this.recibosDeEstadia(vigente._id, 'servicios'),
      ]);
    return {
      // Only the listed fields, whatever the query returns.
      mediciones: mediciones.map(({ _id, fechaRegistro }) => ({
        _id,
        fechaRegistro,
      })),
      vouchers,
      recibosAlquiler,
      recibosServicios,
    };
  }

  /** The newest sent receipts of one type (SPEC 19): only `_id`, `periodo` and `enviadoEn`. */
  private async recibosDeEstadia(
    estadia: Types.ObjectId,
    tipo: 'pago' | 'servicios',
  ): Promise<ReciboDeEstadia[]> {
    try {
      const recibos = await this.comprobanteModel
        .find({ inquilino: estadia, tipo })
        .select('periodo enviadoEn')
        .sort({ enviadoEn: -1, _id: -1 })
        .limit(CARGAS_POR_LISTA)
        .lean<ReciboDeEstadia[]>();
      // Only the listed fields, whatever the query returns.
      return recibos.map(({ _id, periodo, enviadoEn }) => ({
        _id,
        periodo,
        enviadoEn,
      }));
    } catch (error) {
      // SPEC 20: a failing receipt list never takes the readings and vouchers down with it.
      this.logger.error(
        `No se pudieron leer los recibos de ${tipo} de la estadía ${String(estadia)}`,
        error instanceof Error ? error.stack : String(error),
      );
      return [];
    }
  }

  async resetearPassword(id: string): Promise<{ passwordTemporal: string }> {
    const inquilino = await this.inquilinoModel.findById(id);
    if (!inquilino) throw new NotFoundException('Inquilino no encontrado');
    const user = await this.userModel.findOne({
      dniNormalizado: inquilino.dniNormalizado,
      email: inquilino.email,
      role: 'inquilino',
    });
    if (!user) throw new NotFoundException(SIN_CUENTA);

    const passwordTemporal = generarPasswordTemporal();
    user.password = await bcrypt.hash(passwordTemporal, 10);
    await user.save();
    return { passwordTemporal };
  }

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
    const dniAnterior = inquilino.dniNormalizado;
    const emailAnterior = inquilino.email;

    if (inquilino.unidad) {
      await this.mudarConfirmado(inquilino, dto);
    } else if (dto.sedeId !== undefined || dto.unidadId !== undefined) {
      if (dto.sedeId !== undefined) {
        await this.sedeActiva(dto.sedeId);
        inquilino.sede = new Types.ObjectId(dto.sedeId);
      }
      if (dto.unidadId !== undefined) {
        // Same rule as POST /api/unidades/:id/inquilino: no tenant goes into an inactive sede.
        if (dto.sedeId === undefined)
          await this.sedeActiva(String(inquilino.sede));
        await this.unidadActivaDeSede(dto.unidadId, String(inquilino.sede));
        inquilino.unidad = new Types.ObjectId(dto.unidadId);
      }
    }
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
    if (dto.fechaVencimientoContrato !== undefined) {
      inquilino.fechaVencimientoContrato =
        dto.fechaVencimientoContrato === null
          ? null
          : fechaToDate(dto.fechaVencimientoContrato);
    }
    checkVencimiento(
      inquilino.fechaEntrada,
      inquilino.fechaVencimientoContrato,
    );
    checkEmails(inquilino.email, inquilino.email2);
    const cuenta = await this.cuentaParaCambios(
      dniAnterior,
      emailAnterior,
      inquilino.dniNormalizado,
      inquilino.email,
    );

    let guardado: typeof inquilino;
    try {
      guardado = await inquilino.save();
    } catch (error) {
      throw conflictFrom(error);
    }
    // The linked account follows its stay in DNI and email (SPEC 05).
    if (cuenta) {
      await this.userModel.updateOne(
        { _id: cuenta._id },
        {
          $set: {
            dniNormalizado: inquilino.dniNormalizado,
            email: inquilino.email,
          },
        },
      );
    }
    return guardado;
  }

  /**
   * SPEC 25: a confirmed tenant moves to another unit, of its sede or of another one. It always
   * keeps a unit (releasing it is «Liberar»). Sending the current sede and unit checks nothing,
   * so the other fields stay editable even if the current sede or unit are inactive.
   */
  private async mudarConfirmado(
    inquilino: { sede: Types.ObjectId; unidad: Types.ObjectId | null },
    dto: UpdateInquilinoDto,
  ) {
    const sedeId = dto.sedeId ?? String(inquilino.sede);
    const unidadId = dto.unidadId ?? String(inquilino.unidad);
    if (
      sedeId === String(inquilino.sede) &&
      unidadId === String(inquilino.unidad)
    ) {
      return;
    }
    await this.sedeActiva(sedeId);
    await this.unidadActivaDeSede(unidadId, sedeId);
    inquilino.sede = new Types.ObjectId(sedeId);
    inquilino.unidad = new Types.ObjectId(unidadId);
  }

  /**
   * Before a DNI or email change: the account linked to the stay (previous DNI and email), if any,
   * and 409 when another account already has the new DNI or email. `null` when nothing changes.
   */
  private async cuentaParaCambios(
    dniAnterior: string,
    emailAnterior: string,
    dni: string,
    email: string,
  ): Promise<{ _id: unknown } | null> {
    const dniCambiado = dni !== dniAnterior;
    const emailCambiado = email !== emailAnterior;
    if (!dniCambiado && !emailCambiado) return null;

    const cuenta = await this.userModel.findOne({
      dniNormalizado: dniAnterior,
      email: emailAnterior,
      role: 'inquilino',
    });
    const otra = (filtro: Record<string, unknown>) =>
      this.userModel.exists(
        cuenta ? { ...filtro, _id: { $ne: cuenta._id } } : filtro,
      );
    if (dniCambiado && (await otra({ dniNormalizado: dni }))) {
      throw new ConflictException(CUENTA_CON_ESE_DNI);
    }
    // Only a linked account changes its login email; without one, the stay's email is free.
    if (cuenta && emailCambiado && (await otra({ email }))) {
      throw new ConflictException(CUENTA_CON_ESE_CORREO);
    }
    return cuenta;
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
    const guardado = await inquilino.save();
    if (!inquilino.unidad) {
      // Discarding a pending tenant also deactivates its account and frees the DNI, so whoever
      // registered with someone else's DNI loses access and the real owner can register.
      await this.userModel.updateOne(
        {
          dniNormalizado: inquilino.dniNormalizado,
          email: inquilino.email,
          role: 'inquilino',
        },
        { $set: { isActive: false }, $unset: { dniNormalizado: 1 } },
      );
    }
    return guardado;
  }

  /**
   * The current confirmed stay a meter reading or a voucher is uploaded for (SPEC 08).
   * A tenant uploads for its own stay, found like the profile (DNI and email of the account);
   * an admin names the stay with `inquilinoId`. The identity texts come from the stay, never the body.
   */
  async estadiaParaCargar(
    usuario: UsuarioCarga,
    inquilinoId?: unknown,
  ): Promise<EstadiaCarga> {
    const estadia =
      usuario.role === 'admin'
        ? await this.estadiaDelAdmin(inquilinoId)
        : await this.estadiaDeLaCuenta(usuario.sub);
    if (!estadia?.unidad) throw new ConflictException(SIN_UNIDAD_PARA_CARGAR);
    const unidad = await this.unidadModel
      .findById(estadia.unidad)
      .lean<LeanUnidad | null>();
    if (!unidad) throw new ConflictException(SIN_UNIDAD_PARA_CARGAR);
    return {
      inquilino: estadia._id,
      unidad: unidad._id,
      nombre: estadia.nombre,
      apellido: estadia.apellido,
      dni: estadia.dni,
      email: estadia.email,
      identificador: unidad.identificador,
      lecturaCorregida: estadia.lecturaCorregida ?? null,
    };
  }

  private async estadiaDelAdmin(
    inquilinoId: unknown,
  ): Promise<InquilinoVigente | null> {
    if (inquilinoId === undefined || inquilinoId === null) {
      throw new BadRequestException('Elegí el inquilino');
    }
    if (typeof inquilinoId === 'string' && !inquilinoId.trim()) {
      throw new BadRequestException('Elegí el inquilino');
    }
    // Same check as ParseObjectIdPipe: only 24-character hex ids.
    if (typeof inquilinoId !== 'string') {
      throw new BadRequestException('Id inválido');
    }
    new ParseObjectIdPipe().transform(inquilinoId.trim());
    const estadia = await this.inquilinoModel
      .findById(inquilinoId.trim())
      .lean<InquilinoVigente | null>();
    if (!estadia) throw new NotFoundException('Inquilino no encontrado');
    if (estadia.fechaSalida) throw new ConflictException(ESTADIA_TERMINADA);
    return estadia;
  }

  private async estadiaDeLaCuenta(
    cuentaId: string,
  ): Promise<InquilinoVigente | null> {
    const cuenta = await this.userModel.findById(cuentaId).lean<{
      role?: string;
      isActive?: boolean;
      dniNormalizado?: string;
      email: string;
    } | null>();
    if (!cuenta || cuenta.role !== 'inquilino' || !cuenta.isActive) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    // Without a DNI there is no stay to find; never search by an empty filter.
    if (!cuenta.dniNormalizado) return null;
    return this.inquilinoModel
      .findOne({
        dniNormalizado: cuenta.dniNormalizado,
        email: cuenta.email,
        fechaSalida: null,
      })
      .lean<InquilinoVigente | null>();
  }

  /**
   * SPEC 17: the admin fixes the anterior of the stay's next meter reading. Saved readings do not
   * change; the correction is used once.
   */
  async corregirLecturaAnterior(
    id: string,
    body: { valor?: unknown; motivo?: unknown },
    ahora = new Date(),
  ): Promise<{ lecturaCorregida: LecturaCorregida }> {
    const { valor } = body;
    if (typeof valor !== 'number' || !Number.isFinite(valor) || valor < 0) {
      throw new BadRequestException('Ingresá una lectura válida');
    }
    const motivo = typeof body.motivo === 'string' ? body.motivo.trim() : '';
    if (motivo.length < MIN_MOTIVO || motivo.length > MAX_MOTIVO) {
      throw new BadRequestException('Escribí el motivo de la corrección');
    }

    const estadia = await this.inquilinoModel
      .findById(id)
      .lean<InquilinoVigente | null>();
    if (!estadia) throw new NotFoundException('Inquilino no encontrado');
    if (estadia.fechaSalida) throw new ConflictException(ESTADIA_TERMINADA);
    if (!estadia.unidad) throw new ConflictException(SIN_UNIDAD_PARA_CARGAR);

    const lecturaCorregida = { valor, motivo, fecha: ahora };
    await this.inquilinoModel.updateOne(
      { _id: id },
      { $set: { lecturaCorregida } },
    );
    return { lecturaCorregida };
  }

  /**
   * Claims the correction a reading is about to use, before saving it, so it is used once even if
   * a later step fails. A newer correction (other date) stays. False when it was already taken.
   */
  async consumirLecturaCorregida(
    id: Types.ObjectId,
    fecha: Date,
  ): Promise<boolean> {
    const { modifiedCount } = await this.inquilinoModel.updateOne(
      { _id: id, 'lecturaCorregida.fecha': fecha },
      { $set: { lecturaCorregida: null } },
    );
    return modifiedCount === 1;
  }

  /** Puts a claimed correction back when its reading could not be saved, unless a new one was set. */
  async restaurarLecturaCorregida(
    id: Types.ObjectId,
    correccion: LecturaCorregida,
  ): Promise<void> {
    await this.inquilinoModel.updateOne(
      { _id: id, lecturaCorregida: null },
      { $set: { lecturaCorregida: correccion } },
    );
  }

  /**
   * Permanently deletes a person from a current stay: the tenant account with that DNI, every closed
   * stay with that DNI (whatever its email) and, last, the current stay, which frees its unit.
   * The current stay goes last so a failure halfway leaves it listed and the same call can finish.
   */
  async borrar(id: string): Promise<BorradoInquilino> {
    const inquilino = await this.vigente(id);
    const dniNormalizado = inquilino.dniNormalizado;
    // SPEC 17 and 19: the contract PDFs and the sent receipts of every stay about to be deleted go
    // first, so a failure leaves the stays listed and the same call can finish (a file that is
    // already gone is not an error).
    const estadias = await this.inquilinoModel
      .find(dniNormalizado ? { dniNormalizado } : { _id: inquilino._id }, {
        contrato: 1,
      })
      .lean<(Pick<Inquilino, 'contrato'> & { _id?: Types.ObjectId })[]>();
    for (const { contrato } of estadias) {
      if (contrato)
        await borrarContrato(this.inquilinoModel.db, contrato.fileId);
    }
    await this.borrarRecibosDe([
      inquilino._id,
      ...estadias.flatMap(({ _id }) => (_id ? [_id] : [])),
    ]);
    let cuentaBorrada = false;
    let estadiasAnteriores = 0;
    // Without a DNI only the current stay goes: mongoose drops an undefined filter key, and the
    // filter would then match every account and every other stay.
    if (dniNormalizado) {
      const cuenta = await this.userModel.deleteOne({
        role: 'inquilino',
        dniNormalizado,
      });
      cuentaBorrada = cuenta.deletedCount > 0;
      const anteriores = await this.inquilinoModel.deleteMany({
        dniNormalizado,
        _id: { $ne: inquilino._id },
      });
      estadiasAnteriores = anteriores.deletedCount;
    }
    const vigente = await this.inquilinoModel.deleteOne({ _id: inquilino._id });
    return {
      estadiasBorradas: estadiasAnteriores + vigente.deletedCount,
      cuentaBorrada,
    };
  }

  /** SPEC 19: deletes the receipt files of the stays, then their records. A failure throws. */
  private async borrarRecibosDe(estadias: Types.ObjectId[]): Promise<void> {
    const unicas = [
      ...new Map(estadias.map((id) => [String(id), id])).values(),
    ];
    const filtro = { inquilino: { $in: unicas } };
    const recibos = await this.comprobanteModel
      .find(filtro, { archivoId: 1 })
      .lean<{ archivoId: Types.ObjectId }[]>();
    for (const { archivoId } of recibos) {
      await borrarComprobante(this.inquilinoModel.db, archivoId);
    }
    await this.comprobanteModel.deleteMany(filtro);
  }

  /**
   * Stores the contract PDF of a current stay, pending or confirmed (SPEC 17). A previous PDF is
   * replaced: the new file is uploaded, the stay saved and only then the old file deleted, so a
   * failed upload keeps the tenant's contract. A failure deleting the old file is only logged.
   */
  async subirContrato(id: string, pdf: Buffer): Promise<ContratoResumen> {
    const inquilino = await this.vigente(id);
    const connection = this.inquilinoModel.db;
    const anterior = inquilino.contrato?.fileId;

    const fileId = await guardarContrato(
      connection,
      pdf,
      inquilino.dniNormalizado,
    );
    inquilino.contrato = { fileId, tamano: pdf.length, subidoEn: new Date() };
    try {
      await inquilino.save();
    } catch (error) {
      // The stay still points to the previous file; the new one is removed (or logged).
      await this.borrarArchivoHuerfano(fileId);
      throw error;
    }
    if (anterior) await this.borrarArchivoHuerfano(anterior);
    return { tamano: pdf.length, subidoEn: inquilino.contrato.subidoEn };
  }

  /** The contract PDF of a current stay, for the admin (SPEC 17). */
  async contratoDeEstadia(id: string): Promise<ContratoPdf> {
    return this.leerContratoDe(await this.vigente(id));
  }

  /** Clears the contract of a current stay and deletes its file (SPEC 17); the expiry stays. */
  async borrarContratoDeEstadia(id: string): Promise<void> {
    const inquilino = await this.vigente(id);
    const anterior = inquilino.contrato?.fileId;
    if (!anterior) throw new NotFoundException(SIN_CONTRATO);
    inquilino.contrato = null;
    await inquilino.save();
    await this.borrarArchivoHuerfano(anterior);
  }

  /** The contract PDF of the tenant's current stay, found like the profile (SPEC 17). */
  async contratoDeCuenta(
    dniNormalizado: string,
    email: string,
  ): Promise<ContratoPdf> {
    const vigente = await this.inquilinoModel
      .findOne({ dniNormalizado, email, fechaSalida: null })
      .lean<InquilinoVigente | null>();
    if (!vigente) throw new NotFoundException(SIN_CONTRATO);
    return this.leerContratoDe(vigente);
  }

  /**
   * SPEC 19: the PDF of one sent receipt of the tenant's current confirmed stay, found like the
   * profile. Any other case (invalid id, another stay, pending or no stay, missing file) is a 404.
   */
  async reciboDeCuenta(
    dniNormalizado: string,
    email: string,
    id: string,
  ): Promise<ContratoPdf> {
    const noEncontrado = new NotFoundException(RECIBO_NO_ENCONTRADO);
    // Same check as ParseObjectIdPipe, but the contract answers 404 instead of 400.
    if (!OBJECT_ID.test(id) || !dniNormalizado) throw noEncontrado;
    const vigente = await this.inquilinoModel
      .findOne({ dniNormalizado, email, fechaSalida: null })
      .lean<InquilinoVigente | null>();
    if (!vigente?.unidad) throw noEncontrado;
    const recibo = await this.comprobanteModel
      .findOne({ _id: id, inquilino: vigente._id })
      .lean<{ archivoId: Types.ObjectId } | null>();
    if (!recibo) throw noEncontrado;
    const pdf = await leerComprobante(this.inquilinoModel.db, recibo.archivoId);
    if (!pdf) throw noEncontrado;
    // A fixed ASCII name: the uploaded name may hold characters a header cannot carry.
    return { pdf, nombre: `recibo-${id}.pdf` };
  }

  private async leerContratoDe(
    estadia: Pick<Inquilino, 'contrato' | 'dniNormalizado'>,
  ): Promise<ContratoPdf> {
    if (!estadia.contrato) throw new NotFoundException(SIN_CONTRATO);
    const pdf = await leerContrato(
      this.inquilinoModel.db,
      estadia.contrato.fileId,
    );
    if (!pdf) throw new NotFoundException(SIN_CONTRATO);
    return { pdf, nombre: nombreContrato(estadia.dniNormalizado) };
  }

  /** Deletes a file the stay no longer references; a failure leaves an orphan in the log. */
  private async borrarArchivoHuerfano(fileId: Types.ObjectId): Promise<void> {
    try {
      await borrarContrato(this.inquilinoModel.db, fileId);
    } catch (error) {
      this.logger.error(
        `No se pudo borrar el contrato ${String(fileId)} del bucket contratos`,
        error instanceof Error ? error.stack : String(error),
      );
    }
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

  private async sedeActiva(sedeId: string) {
    const sede = await this.sedeModel.findById(sedeId);
    if (!sede) throw new NotFoundException(SEDE_NO_ENCONTRADA);
    if (!sede.activa) throw new ConflictException('La sede está inactiva');
    return sede;
  }

  private async unidadActivaDeSede(unidadId: string, sedeId: string) {
    const unidad = await this.unidadModel.findById(unidadId);
    if (!unidad) throw new NotFoundException(UNIDAD_NO_ENCONTRADA);
    if (String(unidad.sede) !== String(sedeId)) {
      throw new BadRequestException(UNIDAD_DE_OTRA_SEDE);
    }
    if (!unidad.activa) throw new ConflictException('La unidad está inactiva');
    return unidad;
  }

  private async vigente(id: string) {
    const inquilino = await this.inquilinoModel.findById(id);
    if (!inquilino) throw new NotFoundException('Inquilino no encontrado');
    if (inquilino.fechaSalida) throw new ConflictException(ESTADIA_TERMINADA);
    return inquilino;
  }
}
