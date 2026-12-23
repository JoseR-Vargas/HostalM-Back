import {
  Controller,
  Get,
  Inject,
  NotFoundException,
  Optional,
  Param,
  Res,
  UseGuards,
} from '@nestjs/common';
import type { Response } from 'express';
import { existsSync, realpathSync, statSync } from 'fs';
import { extname, join, sep } from 'path';
import { Roles } from '../auth/decorators/roles.decorator';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';
import { RolesGuard } from '../auth/guards/roles.guard';

/** Folder that holds the legacy files (`vouchers/`, `contadores/`). */
export const UPLOADS_ROOT = Symbol('UPLOADS_ROOT');

const CARPETAS = new Set(['vouchers', 'contadores']);
/** Plain file names only: no separators, no leading dot, so nothing outside the folder is reachable. */
const NOMBRE_SEGURO = /^[A-Za-z0-9_-][A-Za-z0-9._-]*$/;

const TIPOS: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.gif': 'image/gif',
  '.webp': 'image/webp',
  '.heic': 'image/heic',
  '.pdf': 'application/pdf',
};

const NO_ENCONTRADO = 'Archivo no encontrado';

/**
 * Legacy files saved on disk before GridFS (`/uploads/vouchers/*`, `/uploads/contadores/*`).
 * They hold payment and meter photos, so only the admin reads them, and no cache stores them.
 */
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles('admin')
@Controller('uploads')
export class UploadsController {
  private readonly root: string;

  constructor(@Optional() @Inject(UPLOADS_ROOT) root?: string) {
    this.root = root ?? join(process.cwd(), 'uploads');
  }

  @Get(':carpeta/:archivo')
  archivo(
    @Param('carpeta') carpeta: string,
    @Param('archivo') archivo: string,
    @Res() res: Response,
  ) {
    if (!CARPETAS.has(carpeta) || !NOMBRE_SEGURO.test(archivo)) {
      throw new NotFoundException(NO_ENCONTRADO);
    }
    const carpetaReal = join(this.root, carpeta);
    const ruta = join(carpetaReal, archivo);
    if (!existsSync(ruta)) throw new NotFoundException(NO_ENCONTRADO);
    // A symlink must not lead outside the folder.
    const real = realpathSync(ruta);
    if (
      !real.startsWith(realpathSync(carpetaReal) + sep) ||
      !statSync(real).isFile()
    ) {
      throw new NotFoundException(NO_ENCONTRADO);
    }
    res.set({
      'Content-Type':
        TIPOS[extname(archivo).toLowerCase()] ?? 'application/octet-stream',
      'Cache-Control': 'private, no-store',
      'X-Content-Type-Options': 'nosniff',
    });
    res.sendFile(real);
  }
}
