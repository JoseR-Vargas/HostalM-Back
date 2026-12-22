import { Body, Controller, Param, Patch, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { UpdateUnidadDto } from './dto/sede.dto';
import { ParseObjectIdPipe } from './parse-object-id.pipe';
import { SedesService } from './sedes.service';

@Controller('unidades')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class UnidadesController {
  constructor(private readonly sedesService: SedesService) {}

  @Patch(':id')
  async actualizar(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: UpdateUnidadDto,
  ) {
    const data = await this.sedesService.actualizarUnidad(id, dto);
    return { success: true, message: 'Unidad actualizada', data };
  }
}
