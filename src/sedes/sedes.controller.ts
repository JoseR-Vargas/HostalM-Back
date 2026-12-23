import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Public } from '../auth/decorators/public.decorator';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { CreateSedeDto, CreateUnidadDto, UpdateSedeDto } from './dto/sede.dto';
import { ParseObjectIdPipe } from './parse-object-id.pipe';
import { SedesService } from './sedes.service';

@Controller('sedes')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class SedesController {
  constructor(private readonly sedesService: SedesService) {}

  @Public()
  @Get('opciones')
  async opciones() {
    const data = await this.sedesService.opciones();
    return { success: true, message: 'Sedes obtenidas', data };
  }

  @Get()
  async listar() {
    const data = await this.sedesService.listar();
    return { success: true, message: 'Sedes obtenidas', data };
  }

  @Post()
  @HttpCode(201)
  async crear(@Body() dto: CreateSedeDto) {
    const data = await this.sedesService.crearSede(dto);
    return { success: true, message: 'Sede creada', data };
  }

  @Patch(':id')
  async actualizar(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateSedeDto,
  ) {
    const data = await this.sedesService.actualizarSede(id, dto);
    return { success: true, message: 'Sede actualizada', data };
  }

  @Post(':id/unidades')
  @HttpCode(201)
  async crearUnidad(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: CreateUnidadDto,
  ) {
    const data = await this.sedesService.crearUnidad(id, dto);
    return { success: true, message: 'Unidad creada', data };
  }
}
