import { Transform } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNotEmpty,
  IsString,
  MaxLength,
} from 'class-validator';
import { IfPresent } from '../../common/validation/if-present';
import { TIPOS_UNIDAD, type TipoUnidad } from '../schemas/unidad.schema';

export const MAX_NOMBRE = 100;
export const MAX_DIRECCION = 200;
export const MAX_IDENTIFICADOR = 100;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

const TIPO_MESSAGE = 'Tipo debe ser "habitacion" o "apartamento"';

export class CreateSedeDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(MAX_NOMBRE)
  nombre: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'La dirección es obligatoria' })
  @MaxLength(MAX_DIRECCION)
  direccion: string;
}

export class UpdateSedeDto {
  @IfPresent()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(MAX_NOMBRE)
  nombre?: string;

  @IfPresent()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'La dirección es obligatoria' })
  @MaxLength(MAX_DIRECCION)
  direccion?: string;

  @IfPresent()
  @IsBoolean()
  activa?: boolean;
}

export class CreateUnidadDto {
  @IsIn(TIPOS_UNIDAD, { message: TIPO_MESSAGE })
  tipo: TipoUnidad;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El identificador es obligatorio' })
  @MaxLength(MAX_IDENTIFICADOR)
  identificador: string;
}

export class UpdateUnidadDto {
  @IfPresent()
  @IsIn(TIPOS_UNIDAD, { message: TIPO_MESSAGE })
  tipo?: TipoUnidad;

  @IfPresent()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El identificador es obligatorio' })
  @MaxLength(MAX_IDENTIFICADOR)
  identificador?: string;

  @IfPresent()
  @IsBoolean()
  activa?: boolean;
}
