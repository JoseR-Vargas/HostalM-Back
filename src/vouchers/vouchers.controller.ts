import {
  Controller,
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
  Req,
  UseGuards,
} from '@nestjs/common';
import { FilesInterceptor } from '@nestjs/platform-express';
import { VouchersService } from './vouchers.service';
import { CreateVoucherDto } from './dto/create-voucher.dto';
import type { Response } from 'express';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';
import {
  InquilinosService,
  UsuarioCarga,
} from '../inquilinos/inquilinos.service';
import type { MemoryUploadedFile } from '../common/uploaded-file';

/** Text fields of POST /vouchers (multipart strings, or JSON values). */
interface CrearVoucherBody {
  inquilinoId?: string;
  monto?: string | number;
  ref4?: string;
  timestamp?: string;
}

// SPEC 08: reading is for the admin only; uploads need a tenant or an admin token.
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('vouchers')
export class VouchersController {
  private readonly logger = new Logger(VouchersController.name);

  constructor(
    private readonly vouchersService: VouchersService,
    private readonly inquilinosService: InquilinosService,
  ) {}

  @Post()
  @Roles('admin', 'inquilino')
  @UseInterceptors(
    FilesInterceptor('files', 10, {
      // No storage option: multer keeps the files in memory (file.buffer).
      limits: {
        fileSize: 20 * 1024 * 1024, // 20MB por archivo (se comprimirá automáticamente)
        files: 10, // Máximo 10 archivos
      },
    }),
  )
  async create(
    @Req() req: { user: UsuarioCarga },
    @Body() body: CrearVoucherBody,
    @UploadedFiles() files: MemoryUploadedFile[],
  ) {
    // The identity comes from the stay (a tenant's own, or `inquilinoId` for an admin); the body's is ignored.
    const estadia = await this.inquilinosService.estadiaParaCargar(
      req.user,
      body.inquilinoId,
    );

    // Convertir monto string a número
    const monto = parseFloat(body.monto?.toString().replace(',', '.') || '0');

    // Preparar datos para el DTO
    const createVoucherDto: CreateVoucherDto = {
      nombre: estadia.nombre,
      apellido: estadia.apellido,
      dni: estadia.dni,
      email: estadia.email,
      // SPEC 26: optional, kept only when an older client still sends it.
      ...(body.ref4 ? { ref4: body.ref4 } : {}),
      hab: estadia.identificador,
      inquilino: estadia.inquilino,
      unidad: estadia.unidad,
      monto: monto,
      timestamp: new Date(body.timestamp || new Date()),
      fotos: [], // deprecated para almacenamiento en DB
    };

    const voucher = await this.vouchersService.createWithImages(
      createVoucherDto,
      files || [],
    );
    return {
      success: true,
      message: 'Voucher registrado exitosamente',
      data: voucher,
    };
  }

  @Get(':id/image/:filename')
  async getImage(
    @Param('id') id: string,
    @Param('filename') filename: string,
    @Res() res: Response,
  ) {
    try {
      const file = await this.vouchersService.findImage(id, filename);
      if (!file) {
        throw new NotFoundException('Imagen no encontrada');
      }

      res.setHeader('Content-Type', file.mimeType);
      res.setHeader('Content-Length', file.size.toString());
      res.setHeader('Cache-Control', 'private, no-store'); // Admin only: no cache keeps it after logout

      // Si es GridFS, hacer pipe del stream
      if (file.type === 'gridfs') {
        file.stream.pipe(res);
      }
      // Si es buffer (datos antiguos), enviar directamente
      else if (file.type === 'buffer') {
        res.send(file.data);
      } else {
        throw new InternalServerErrorException('Tipo de archivo no soportado');
      }
    } catch (error) {
      this.logger.error(
        `Error al obtener imagen ${filename} para voucher ${id}:`,
        error,
      );
      if (error instanceof NotFoundException) {
        throw error;
      }
      throw new InternalServerErrorException('Error al obtener la imagen');
    }
  }

  @Get()
  async findAll() {
    const vouchers = await this.vouchersService.findAll();
    return {
      success: true,
      data: vouchers,
      total: vouchers.length,
    };
  }

  @Get('habitacion/:hab')
  async findByHabitacion(@Param('hab') hab: string) {
    const vouchers = await this.vouchersService.findByHabitacion(hab);
    return {
      success: true,
      data: vouchers,
      total: vouchers.length,
    };
  }

  @Get('dni/:dni')
  async findByDni(@Param('dni') dni: string) {
    const vouchers = await this.vouchersService.findByDni(dni);
    return {
      success: true,
      data: vouchers,
      total: vouchers.length,
    };
  }
}
