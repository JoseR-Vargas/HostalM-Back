import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { InjectModel } from '@nestjs/mongoose';
import * as bcrypt from 'bcryptjs';
import { Model, Types } from 'mongoose';
import { LoginDto } from './dto/login.dto';
import { User, UserDocument } from './schemas/user.schema';

/** An active admin account without its password hash. */
type UsuarioValidado = Omit<User, 'password'> & { _id: Types.ObjectId };

@Injectable()
export class AuthService {
  constructor(
    @InjectModel(User.name) private userModel: Model<UserDocument>,
    private jwtService: JwtService,
    private configService: ConfigService,
  ) {}

  async validateUser(
    email: string,
    password: string,
  ): Promise<UsuarioValidado | null> {
    const user = await this.userModel.findOne({ email, isActive: true });

    // Only admins log in here; tenants use POST /api/auth/inquilinos/login.
    if (
      user?.role === 'admin' &&
      user.password &&
      (await bcrypt.compare(password, user.password))
    ) {
      const result = user.toObject<User & { _id: Types.ObjectId }>();
      delete result.password;
      return result;
    }
    return null;
  }

  async login(loginDto: LoginDto) {
    const user = await this.validateUser(loginDto.email, loginDto.password);

    if (!user) {
      throw new UnauthorizedException('Credenciales incorrectas');
    }

    // Actualizar último login
    await this.userModel.findByIdAndUpdate(user._id, { lastLogin: new Date() });

    const payload = {
      email: user.email,
      sub: user._id,
      role: user.role,
    };

    return {
      success: true,
      access_token: this.jwtService.sign(payload),
      user: {
        id: user._id,
        email: user.email,
        role: user.role,
      },
    };
  }

  async createInitialUser(): Promise<void> {
    const adminEmail = this.configService.get<string>('ADMIN_EMAIL');
    const adminPassword = this.configService.get<string>('ADMIN_PASSWORD');

    if (!adminEmail || !adminPassword) {
      console.error(
        'Variables de entorno ADMIN_EMAIL y ADMIN_PASSWORD son requeridas',
      );
      return;
    }

    const existingUser = await this.userModel.findOne({ email: adminEmail });

    if (!existingUser) {
      const hashedPassword = await bcrypt.hash(adminPassword, 10);

      const adminUser = new this.userModel({
        email: adminEmail,
        password: hashedPassword,
        role: 'admin',
        isActive: true,
      });

      await adminUser.save();
      console.log(`Usuario administrador creado: ${adminEmail}`);
    }
  }
}
