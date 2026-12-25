import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { Model, Types } from 'mongoose';
import { isDuplicateKeyOn } from '../common/mongo-errors';
import {
  CargasDeEstadia,
  ContratoPdf,
  CUENTA_CON_ESE_DNI,
  InquilinosService,
  PerfilInquilino,
} from '../inquilinos/inquilinos.service';
import { normalizarDni } from '../inquilinos/schemas/inquilino.schema';
import {
  LoginInquilinoDto,
  RegistroInquilinoDto,
} from './dto/inquilinos-auth.dto';
import { User } from './schemas/user.schema';

const CUENTA_CON_ESE_CORREO = 'Ya hay una cuenta con ese correo';
const DNI_DE_OTRO_INQUILINO =
  'Ya hay un inquilino con ese DNI. Contactá al hostal.';
const CREDENCIALES_INCORRECTAS = 'Credenciales incorrectas';
/** Lifetime of the tenant token (SPEC 16). */
const TOKEN_INQUILINO_EXPIRA = '7d';

export interface SesionInquilino {
  access_token: string;
  perfil: PerfilInquilino;
}

/** A tenant account about to be created: a password hash, a Google id, or both. */
export interface DatosCuenta {
  nombre: string;
  apellido: string;
  dni: string;
  email: string;
  sedeId: string;
  password?: string;
  googleId?: string;
}

interface CuentaInquilino {
  _id: Types.ObjectId | string;
  email: string;
  dniNormalizado?: string;
}

function conflictoDeCuenta(error: unknown): unknown {
  if (isDuplicateKeyOn(error, 'email') || isDuplicateKeyOn(error, 'googleId')) {
    return new ConflictException(CUENTA_CON_ESE_CORREO);
  }
  if (isDuplicateKeyOn(error, 'dniNormalizado')) {
    return new ConflictException(CUENTA_CON_ESE_DNI);
  }
  return error;
}

@Injectable()
export class InquilinosAuthService {
  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly inquilinos: InquilinosService,
    private readonly jwtService: JwtService,
  ) {}

  async registrar(dto: RegistroInquilinoDto): Promise<SesionInquilino> {
    const password = await bcrypt.hash(dto.password, 10);
    return this.crearCuenta({
      nombre: dto.nombre,
      apellido: dto.apellido,
      dni: dto.dni,
      email: dto.email,
      sedeId: dto.sedeId,
      password,
    });
  }

  /** The five registration rules of SPEC 05, shared by password and Google sign-up. */
  async crearCuenta(datos: DatosCuenta): Promise<SesionInquilino> {
    const email = datos.email.trim().toLowerCase();
    const dniNormalizado = normalizarDni(datos.dni);
    if (!dniNormalizado) throw new BadRequestException('El DNI no es válido');

    if (await this.userModel.exists({ email })) {
      throw new ConflictException(CUENTA_CON_ESE_CORREO);
    }
    if (await this.userModel.exists({ dniNormalizado })) {
      throw new ConflictException(CUENTA_CON_ESE_DNI);
    }

    const vigente = await this.inquilinos.vigentePorDni(dniNormalizado);
    let estadiaNueva: { _id: Types.ObjectId | string } | null = null;
    if (vigente) {
      // Linking needs both the DNI and the email: knowing a DNI is not enough.
      if (vigente.email !== email) {
        throw new ConflictException(DNI_DE_OTRO_INQUILINO);
      }
    } else {
      estadiaNueva = await this.inquilinos.crearEnSede({
        nombre: datos.nombre,
        apellido: datos.apellido,
        dni: datos.dni,
        email,
        sedeId: datos.sedeId,
      });
    }

    let cuenta: CuentaInquilino;
    try {
      cuenta = await this.userModel.create({
        email,
        password: datos.password,
        googleId: datos.googleId,
        role: 'inquilino',
        dniNormalizado,
        isActive: true,
      });
    } catch (error) {
      if (estadiaNueva) await this.inquilinos.eliminar(estadiaNueva._id);
      throw conflictoDeCuenta(error);
    }
    return this.sesion(cuenta);
  }

  async login(dto: LoginInquilinoDto): Promise<SesionInquilino> {
    const email = dto.email.trim().toLowerCase();
    const cuenta = await this.userModel.findOne({
      email,
      role: 'inquilino',
      isActive: true,
    });
    if (
      !cuenta?.password ||
      !(await bcrypt.compare(dto.password, cuenta.password))
    ) {
      throw new UnauthorizedException(CREDENCIALES_INCORRECTAS);
    }
    await this.userModel.updateOne(
      { _id: cuenta._id },
      { $set: { lastLogin: new Date() } },
    );
    return this.sesion(cuenta);
  }

  async perfil(userId: string): Promise<PerfilInquilino> {
    const cuenta = await this.userModel.findById(userId);
    if (!cuenta || cuenta.role !== 'inquilino' || !cuenta.isActive) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    return this.inquilinos.perfilPorDni(
      cuenta.dniNormalizado ?? '',
      cuenta.email,
    );
  }

  /** The last meter readings and vouchers of the account's current stay (SPEC 16). */
  async cargas(userId: string): Promise<CargasDeEstadia> {
    const cuenta = await this.userModel.findById(userId);
    if (!cuenta || cuenta.role !== 'inquilino' || !cuenta.isActive) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    return this.inquilinos.cargasDeEstadia(
      cuenta.dniNormalizado ?? '',
      cuenta.email,
    );
  }

  /** The contract PDF of the account's current stay (SPEC 17). */
  async contrato(userId: string): Promise<ContratoPdf> {
    const cuenta = await this.userModel.findById(userId);
    if (!cuenta || cuenta.role !== 'inquilino' || !cuenta.isActive) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    return this.inquilinos.contratoDeCuenta(
      cuenta.dniNormalizado ?? '',
      cuenta.email,
    );
  }

  /** One sent receipt PDF of the account's current stay (SPEC 19). */
  async recibo(userId: string, id: string): Promise<ContratoPdf> {
    const cuenta = await this.userModel.findById(userId);
    if (!cuenta || cuenta.role !== 'inquilino' || !cuenta.isActive) {
      throw new UnauthorizedException('Invalid or expired token');
    }
    return this.inquilinos.reciboDeCuenta(
      cuenta.dniNormalizado ?? '',
      cuenta.email,
      id,
    );
  }

  /**
   * Signs the tenant token and reads the profile. The tenant token lasts 7 days (SPEC 16);
   * the admin keeps the 24 h default of the JWT module.
   */
  async sesion(cuenta: CuentaInquilino): Promise<SesionInquilino> {
    const access_token = this.jwtService.sign(
      { sub: String(cuenta._id), email: cuenta.email, role: 'inquilino' },
      { expiresIn: TOKEN_INQUILINO_EXPIRA },
    );
    const perfil = await this.inquilinos.perfilPorDni(
      cuenta.dniNormalizado ?? '',
      cuenta.email,
    );
    return { access_token, perfil };
  }
}
