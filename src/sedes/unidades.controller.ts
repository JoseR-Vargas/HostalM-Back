import { Body, Controller, Param, Patch, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { UpdateUnidadDto } from './dto/sede.dto';
import { ParseObjectIdPipe } from './parse-object-id.pipe';
import { SedesService } from './sedes.service';

@Controller('unidades')
@UseGuards(JwtAuthGuard)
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
