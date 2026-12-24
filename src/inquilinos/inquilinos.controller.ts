import {
  Body,
  Controller,
  Delete,
  Get,
  Header,
  HttpCode,
  Param,
  Patch,
  Post,
  Put,
  Query,
  UploadedFile,
  UseFilters,
  UseGuards,
  UseInterceptors,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { ContratoSubido } from './contrato-http';
import {
  checkContratoPdf,
  ContratoTooLargeFilter,
  contratoResponse,
  MAX_CONTRATO_BYTES,
} from './contrato-http';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import { ParseObjectIdPipe } from '../sedes/parse-object-id.pipe';
import {
  CreateInquilinoAdminDto,
  CreateInquilinoDto,
  CorregirLecturaAnteriorDto,
  LiberarInquilinoDto,
  ListarInquilinosQuery,
  UpdateInquilinoDto,
} from './dto/inquilino.dto';
import { InquilinosService } from './inquilinos.service';

@Controller()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
export class InquilinosController {
  constructor(private readonly inquilinosService: InquilinosService) {}

  @Get('inquilinos')
  async listar(@Query() query: ListarInquilinosQuery) {
    const data = await this.inquilinosService.listar(query.estado);
    return { success: true, message: 'Inquilinos obtenidos', data };
  }

  @Post('inquilinos')
  @HttpCode(201)
  async crearEnSede(@Body() dto: CreateInquilinoAdminDto) {
    const data = await this.inquilinosService.crearEnSede(dto);
    return { success: true, message: 'Inquilino cargado', data };
  }

  @Post('inquilinos/:id/reset-password')
  @HttpCode(200)
  async resetearPassword(@Param('id', ParseObjectIdPipe) id: string) {
    const data = await this.inquilinosService.resetearPassword(id);
    return { success: true, message: 'Contraseña reseteada', data };
  }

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

  /** SPEC 17: fixes the anterior of the stay's next meter reading. */
  @Patch('inquilinos/:id/lectura-anterior')
  async corregirLecturaAnterior(
    @Param('id', ParseObjectIdPipe) id: string,
    @Body() dto: CorregirLecturaAnteriorDto,
  ) {
    const data = await this.inquilinosService.corregirLecturaAnterior(id, {
      valor: dto.valor,
      motivo: dto.motivo,
    });
    return { success: true, message: 'Lectura anterior corregida', data };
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

  @Delete('inquilinos/:id')
  @HttpCode(200)
  async borrar(@Param('id', ParseObjectIdPipe) id: string) {
    const data = await this.inquilinosService.borrar(id);
    return { success: true, message: 'Inquilino borrado', data };
  }

  /** SPEC 17: uploads or replaces the contract PDF of a current stay. */
  @Put('inquilinos/:id/contrato')
  @HttpCode(200)
  @UseFilters(ContratoTooLargeFilter)
  @UseInterceptors(
    FileInterceptor('contrato', {
      // No storage option: multer keeps the file in memory (file.buffer). Busboy cuts a file when
      // it reaches `fileSize`, so the limit is one byte above the largest accepted PDF.
      limits: { fileSize: MAX_CONTRATO_BYTES + 1, files: 1 },
    }),
  )
  async subirContrato(
    @Param('id', ParseObjectIdPipe) id: string,
    @UploadedFile() file?: ContratoSubido,
  ) {
    const pdf = checkContratoPdf(file);
    const contrato = await this.inquilinosService.subirContrato(id, pdf);
    return { success: true, message: 'Contrato cargado', data: { contrato } };
  }

  @Get('inquilinos/:id/contrato')
  @Header('Cache-Control', 'no-store')
  async contrato(@Param('id', ParseObjectIdPipe) id: string) {
    return contratoResponse(await this.inquilinosService.contratoDeEstadia(id));
  }

  @Delete('inquilinos/:id/contrato')
  @HttpCode(200)
  async borrarContrato(@Param('id', ParseObjectIdPipe) id: string) {
    await this.inquilinosService.borrarContratoDeEstadia(id);
    return { success: true, message: 'Contrato borrado' };
  }
}
