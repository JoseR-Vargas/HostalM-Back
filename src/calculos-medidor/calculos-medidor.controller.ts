import {
  Controller,
  Delete,
  Get,
  Post,
  Body,
  Param,
  UseInterceptors,
  UploadedFiles,
  Res,
  NotFoundException,
  InternalServerErrorException,
  Logger,
  UseGuards,
  Req,
  HttpException,
  Query,
} from '@nestjs/common';
import { FileFieldsInterceptor } from '@nestjs/platform-express';
import { CalculosMedidorService } from './calculos-medidor.service';
import type { Response } from 'express';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { Roles } from '../auth/decorators/roles.decorator';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  InquilinosService,
  UsuarioCarga,
} from '../inquilinos/inquilinos.service';
import type { MemoryUploadedFile } from '../common/uploaded-file';
import { ParseObjectIdPipe } from '../sedes/parse-object-id.pipe';

/** Multipart text fields of POST /calculos-medidor. */
interface CrearCalculoBody {
  inquilinoId?: string;
  medicionAnterior?: string;
  medicionActual?: string;
  consumoCalculado?: string;
  montoTotal?: string;
  precioKWH?: string;
  fechaRegistro?: string;
  timestamp?: string;
}

@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('calculos-medidor')
export class CalculosMedidorController {
  private readonly logger = new Logger(CalculosMedidorController.name);

  constructor(
    private readonly calculosMedidorService: CalculosMedidorService,
    private readonly inquilinosService: InquilinosService,
  ) {}

  /**
   * Crea un nuevo cálculo de medidor
   * Acepta dos archivos: fotoAnterior y fotoActual
   */
  // SPEC 08: a tenant uploads for its own stay; an admin for `inquilinoId`.
  @Roles('admin', 'inquilino')
  @Post()
  @UseInterceptors(
    FileFieldsInterceptor(
      [
        { name: 'fotoAnterior', maxCount: 1 },
        { name: 'fotoActual', maxCount: 1 },
      ],
      {
        // No storage option: multer keeps the files in memory (file.buffer).
        limits: { fileSize: 20 * 1024 * 1024 }, // 20MB por archivo (se comprimirán automáticamente)
      },
    ),
  )
  async create(
    @Req() req: { user: UsuarioCarga },
    @Body() body: CrearCalculoBody,
    @UploadedFiles()
    files: {
      fotoAnterior?: MemoryUploadedFile[];
      fotoActual?: MemoryUploadedFile[];
    },
  ) {
    try {
      // The identity comes from the stay; the body's nombre, apellido, dni and habitacion are ignored.
      const estadia = await this.inquilinosService.estadiaParaCargar(
        req.user,
        body.inquilinoId,
      );
      // SPEC 17: the reading chain decides the anterior, consumption, amount and date.
      const calculo = await this.calculosMedidorService.registrar(
        estadia,
        body,
        {
          fotoAnterior: files?.fotoAnterior?.[0],
          fotoActual: files?.fotoActual?.[0],
        },
      );

      return {
        success: true,
        message: 'Cálculo de medidor registrado exitosamente',
        data: calculo,
      };
    } catch (error) {
      // Validation, stay and permission errors keep their status (400, 401, 404, 409)
      if (error instanceof HttpException) {
        throw error;
      }

      // Para cualquier otro error, loguear y mostrar mensaje genérico
      this.logger.error(
        'Error al procesar solicitud de cálculo de medidor',
        error,
      );
      throw new InternalServerErrorException(
        'No se pudo procesar su solicitud. Intente nuevamente en unos minutos.',
      );
    }
  }

  /**
   * SPEC 17: the anterior the next reading of the stay will use. A tenant asks for its own stay;
   * an admin for `inquilinoId`. Declared before `GET /:id`.
   */
  @Roles('admin', 'inquilino')
  @Get('anterior')
  async anterior(
    @Req() req: { user: UsuarioCarga },
    @Query('inquilinoId') inquilinoId?: string,
  ) {
    const estadia = await this.inquilinosService.estadiaParaCargar(
      req.user,
      inquilinoId,
    );
    const { inicial, medicionAnterior, origen, fecha, yaCargoEsteMes } =
      await this.calculosMedidorService.anteriorDeEstadia(estadia);
    return {
      success: true,
      data: { inicial, medicionAnterior, origen, fecha, yaCargoEsteMes },
    };
  }

  /**
   * Obtiene todos los cálculos
   */
  @Get()
  async findAll() {
    const calculos = await this.calculosMedidorService.findAll();
    return {
      success: true,
      data: calculos,
      total: calculos.length,
    };
  }

  /**
   * Obtiene cálculos por habitación
   */
  @Get('habitacion/:habitacion')
  async findByHabitacion(@Param('habitacion') habitacion: string) {
    const calculos =
      await this.calculosMedidorService.findByHabitacion(habitacion);
    return {
      success: true,
      data: calculos,
      total: calculos.length,
    };
  }

  /**
   * Obtiene cálculos por DNI
   */
  @Get('dni/:dni')
  async findByDni(@Param('dni') dni: string) {
    const calculos = await this.calculosMedidorService.findByDni(dni);
    return {
      success: true,
      data: calculos,
      total: calculos.length,
    };
  }

  /**
   * Obtiene un cálculo específico por ID
   */
  @Get(':id')
  async findOne(@Param('id') id: string) {
    const calculo = await this.calculosMedidorService.findOne(id);
    if (!calculo) {
      throw new NotFoundException('Cálculo no encontrado');
    }
    return {
      success: true,
      data: calculo,
    };
  }

  /** SPEC 18: an admin deletes a reading for good, with its own photos. */
  @Delete(':id')
  async borrar(@Param('id', ParseObjectIdPipe) id: string) {
    await this.calculosMedidorService.borrar(id);
    return { success: true, message: 'Medición borrada' };
  }

  /**
   * Obtiene la foto de medición anterior
   */
  @Get(':id/foto-anterior')
  async getFotoAnterior(@Param('id') id: string, @Res() res: Response) {
    const resource =
      await this.calculosMedidorService.getFotoAnteriorResource(id);
    if (!resource) {
      throw new NotFoundException('Foto de medición anterior no encontrada');
    }

    res.set({
      'Content-Type': resource.mimeType,
      'Cache-Control': 'private, no-store',
    });
    if (resource.type === 'gridfs') {
      resource.stream.on('error', () => res.status(404).end());
      resource.stream.pipe(res);
    } else {
      res.set({ 'Content-Length': resource.data.length });
      res.send(resource.data);
    }
  }

  /**
   * Obtiene la foto de medición actual
   */
  @Get(':id/foto-actual')
  async getFotoActual(@Param('id') id: string, @Res() res: Response) {
    const resource =
      await this.calculosMedidorService.getFotoActualResource(id);
    if (!resource) {
      throw new NotFoundException('Foto de medición actual no encontrada');
    }

    res.set({
      'Content-Type': resource.mimeType,
      'Cache-Control': 'private, no-store',
    });
    if (resource.type === 'gridfs') {
      resource.stream.on('error', () => res.status(404).end());
      resource.stream.pipe(res);
    } else {
      res.set({ 'Content-Length': resource.data.length });
      res.send(resource.data);
    }
  }

  /**
   * Obtiene estadísticas de consumo por habitación
   */
  @Get('estadisticas/habitacion/:habitacion')
  async getEstadisticas(@Param('habitacion') habitacion: string) {
    const estadisticas =
      await this.calculosMedidorService.getEstadisticasByHabitacion(habitacion);

    if (!estadisticas) {
      throw new NotFoundException(
        'No se encontraron registros para esta habitación',
      );
    }

    return {
      success: true,
      data: estadisticas,
    };
  }
}
