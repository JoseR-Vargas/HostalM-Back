import {
  Body,
  Controller,
  HttpCode,
  Param,
  Patch,
  Post,
  UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ParseObjectIdPipe } from '../sedes/parse-object-id.pipe';
import {
  CreateInquilinoDto,
  LiberarInquilinoDto,
  UpdateInquilinoDto,
} from './dto/inquilino.dto';
import { InquilinosService } from './inquilinos.service';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class InquilinosController {
  constructor(private readonly inquilinosService: InquilinosService) {}

  @Post('unidades/:id/inquilino')
  @HttpCode(201)
  async crear(
    @Param('id', ParseObjectIdPipe) unidadId: string,
    @Body() dto: CreateInquilinoDto,
  ) {
    const data = await this.inquilinosService.crear(unidadId, dto);
    return { success: true, message: 'Inquilino cargado', data };
  }

  @Patch('inquilinos/:id')
  async actualizar(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateInquilinoDto,
  ) {
    const data = await this.inquilinosService.actualizar(id, dto);
    return { success: true, message: 'Inquilino actualizado', data };
  }

  @Post('inquilinos/:id/liberar')
  @HttpCode(200)
  async liberar(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: LiberarInquilinoDto,
  ) {
    const data = await this.inquilinosService.liberar(id, dto);
    return { success: true, message: 'Unidad liberada', data };
  }
}
