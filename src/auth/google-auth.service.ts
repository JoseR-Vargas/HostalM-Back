import {
  Injectable,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import { OAuth2Client } from 'google-auth-library';
import { Model } from 'mongoose';
import { RegistroGoogleDto } from './dto/inquilinos-auth.dto';
import {
  InquilinosAuthService,
  SesionInquilino,
} from './inquilinos-auth.service';
import { User } from './schemas/user.schema';

const GOOGLE_FALLO = 'No se pudo iniciar sesión con Google';
const REGISTRO_VENCIDO = 'El registro con Google venció; volvé a intentarlo';
const REGISTRO_PURPOSE = 'registro-google';
const REGISTRO_EXPIRA_SEGUNDOS = 15 * 60;

export interface RegistroGooglePendiente {
  registroToken: string;
  nombre: string;
  apellido: string;
  email: string;
}

interface DatosRegistroGoogle {
  email: string;
  nombre: string;
  apellido: string;
  googleId: string;
  purpose: string;
}

/** Google sign-in for tenants: verifies the Google ID token in the backend. */
@Injectable()
export class GoogleAuthService {
  private client?: OAuth2Client;

  constructor(
    @InjectModel(User.name) private readonly userModel: Model<User>,
    private readonly inquilinosAuth: InquilinosAuthService,
    private readonly jwtService: JwtService,
    private readonly config: ConfigService,
  ) {}

  /** A session when the Google user has an account; otherwise a short token to finish sign-up. */
  async login(
    credential: string,
  ): Promise<SesionInquilino | RegistroGooglePendiente> {
    const google = await this.verificar(credential);

    const cuenta =
      (await this.userModel.findOne({ googleId: google.googleId })) ??
      (await this.userModel.findOne({ email: google.email }));
    if (cuenta) {
      if (cuenta.role !== 'inquilino' || !cuenta.isActive) {
        throw new UnauthorizedException(GOOGLE_FALLO);
      }
      if (cuenta.googleId && cuenta.googleId !== google.googleId) {
        throw new UnauthorizedException(GOOGLE_FALLO);
      }
      if (!cuenta.googleId) {
        // Google verified this email, so the password account can also sign in with Google.
        cuenta.googleId = google.googleId;
        await cuenta.save();
      }
      return this.inquilinosAuth.sesion(cuenta);
    }

    const registroToken = this.jwtService.sign(
      { ...google, purpose: REGISTRO_PURPOSE },
      { expiresIn: REGISTRO_EXPIRA_SEGUNDOS },
    );
    return {
      registroToken,
      nombre: google.nombre,
      apellido: google.apellido,
      email: google.email,
    };
  }

  /** Finishes a Google sign-up with the DNI and sede («Completá tu perfil»). */
  async registrar(dto: RegistroGoogleDto): Promise<SesionInquilino> {
    let datos: DatosRegistroGoogle;
    try {
      datos = this.jwtService.verify<DatosRegistroGoogle>(dto.registroToken);
    } catch {
      throw new UnauthorizedException(REGISTRO_VENCIDO);
    }
    if (datos.purpose !== REGISTRO_PURPOSE || !datos.email || !datos.googleId) {
      throw new UnauthorizedException(REGISTRO_VENCIDO);
    }
    return this.inquilinosAuth.crearCuenta({
      nombre: dto.nombre,
      apellido: dto.apellido,
      dni: dto.dni,
      sedeId: dto.sedeId,
      email: datos.email,
      googleId: datos.googleId,
    });
  }

  private async verificar(credential: string) {
    const clientId = this.config.get<string>('GOOGLE_CLIENT_ID');
    if (!clientId) {
      throw new ServiceUnavailableException('Login con Google no configurado');
    }
    this.client ??= new OAuth2Client(clientId);

    let payload: Record<string, unknown> | undefined;
    try {
      const ticket = await this.client.verifyIdToken({
        idToken: credential,
        audience: clientId,
      });
      payload = ticket.getPayload() as Record<string, unknown> | undefined;
    } catch {
      throw new UnauthorizedException(GOOGLE_FALLO);
    }
    if (
      typeof payload?.email !== 'string' ||
      typeof payload.sub !== 'string' ||
      payload.email_verified !== true
    ) {
      throw new UnauthorizedException(GOOGLE_FALLO);
    }
    return {
      email: payload.email.trim().toLowerCase(),
      nombre: typeof payload.given_name === 'string' ? payload.given_name : '',
      apellido:
        typeof payload.family_name === 'string' ? payload.family_name : '',
      googleId: payload.sub,
    };
  }
}
