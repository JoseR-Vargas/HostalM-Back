import {
  Body,
  Controller,
  Get,
  HttpCode,
  Post,
  Req,
  UseGuards,
} from '@nestjs/common';
import { Roles } from './decorators/roles.decorator';
import {
  GoogleLoginDto,
  LoginInquilinoDto,
  RegistroGoogleDto,
  RegistroInquilinoDto,
} from './dto/inquilinos-auth.dto';
import { GoogleAuthService } from './google-auth.service';
import { JwtAuthGuard } from './guards/jwt-auth.guard';
import { RolesGuard } from './guards/roles.guard';
import { InquilinosAuthService } from './inquilinos-auth.service';

/** Tenant accounts (SPEC 05). Every route is public except `me` and `me/cargas`. */
@Controller('auth')
export class InquilinosAuthController {
  constructor(
    private readonly inquilinosAuth: InquilinosAuthService,
    private readonly googleAuth: GoogleAuthService,
  ) {}

  @Post('inquilinos/registro')
  @HttpCode(201)
  async registrar(@Body() dto: RegistroInquilinoDto) {
    const data = await this.inquilinosAuth.registrar(dto);
    return { success: true, message: 'Cuenta creada', data };
  }

  @Post('inquilinos/login')
  @HttpCode(200)
  async login(@Body() dto: LoginInquilinoDto) {
    const data = await this.inquilinosAuth.login(dto);
    return { success: true, message: 'Sesión iniciada', data };
  }

  @Post('google')
  @HttpCode(200)
  async google(@Body() dto: GoogleLoginDto) {
    const data = await this.googleAuth.login(dto.credential);
    return { success: true, message: 'Sesión con Google', data };
  }

  @Post('inquilinos/registro/google')
  @HttpCode(201)
  async registrarConGoogle(@Body() dto: RegistroGoogleDto) {
    const data = await this.googleAuth.registrar(dto);
    return { success: true, message: 'Cuenta creada', data };
  }

  @Get('inquilinos/me')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('inquilino')
  async me(@Req() req: { user: { sub: string } }) {
    const data = await this.inquilinosAuth.perfil(req.user.sub);
    return { success: true, message: 'Perfil obtenido', data };
  }

  @Get('inquilinos/me/cargas')
  @UseGuards(JwtAuthGuard, RolesGuard)
  @Roles('inquilino')
  async cargas(@Req() req: { user: { sub: string } }) {
    const data = await this.inquilinosAuth.cargas(req.user.sub);
    return { success: true, message: 'Cargas obtenidas', data };
  }
}
