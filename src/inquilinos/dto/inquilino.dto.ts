import { Transform } from 'class-transformer';
import {
  Allow,
  IsEmail,
  IsIn,
  IsMongoId,
  IsOptional,
  IsNotEmpty,
  IsString,
  MaxLength,
  Validate,
  ValidateIf,
  ValidatorConstraint,
  ValidatorConstraintInterface,
} from 'class-validator';
import { IfPresent } from '../../common/validation/if-present';
import { isFechaValida } from '../fechas';

export const MAX_NOMBRE = 100;
export const MAX_DNI = 20;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

@ValidatorConstraint({ name: 'fecha' })
class FechaConstraint implements ValidatorConstraintInterface {
  validate(value: unknown): boolean {
    return isFechaValida(value);
  }

  defaultMessage(): string {
    return 'La fecha debe tener el formato YYYY-MM-DD';
  }
}

/** `email2` may be omitted or `''` (no second email); `null` and malformed values are rejected. */
const IfEmail2Given = () =>
  ValidateIf(
    (_object: object, value: unknown) => value !== undefined && value !== '',
  );

export class CreateInquilinoDto {
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(MAX_NOMBRE)
  nombre: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El apellido es obligatorio' })
  @MaxLength(MAX_NOMBRE)
  apellido: string;

  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El DNI es obligatorio' })
  @MaxLength(MAX_DNI)
  dni: string;

  @Transform(trim)
  @IsEmail({}, { message: 'El correo no es válido' })
  email: string;

  @IfEmail2Given()
  @Transform(trim)
  @IsEmail({}, { message: 'El segundo correo no es válido' })
  email2?: string;

  @IfPresent()
  @Validate(FechaConstraint)
  fechaEntrada?: string;
}

export class UpdateInquilinoDto {
  @IfPresent()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El nombre es obligatorio' })
  @MaxLength(MAX_NOMBRE)
  nombre?: string;

  @IfPresent()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El apellido es obligatorio' })
  @MaxLength(MAX_NOMBRE)
  apellido?: string;

  @IfPresent()
  @Transform(trim)
  @IsString()
  @IsNotEmpty({ message: 'El DNI es obligatorio' })
  @MaxLength(MAX_DNI)
  dni?: string;

  @IfPresent()
  @Transform(trim)
  @IsEmail({}, { message: 'El correo no es válido' })
  email?: string;

  @IfEmail2Given()
  @Transform(trim)
  @IsEmail({}, { message: 'El segundo correo no es válido' })
  email2?: string;

  @IfPresent()
  @Validate(FechaConstraint)
  fechaEntrada?: string;

  /** SPEC 17: a date later than `fechaEntrada`, or `null` to clear it. */
  @ValidateIf(
    (_object: object, value: unknown) => value !== undefined && value !== null,
  )
  @Validate(FechaConstraint)
  fechaVencimientoContrato?: string | null;

  /** A confirmed tenant changing its sede also needs a unit of that sede (SPEC 25). */
  @IfPresent()
  @IsMongoId({ message: 'La sede no es válida' })
  sedeId?: string;

  /** Assigning it confirms a pending tenant; on a confirmed one it moves the stay (SPEC 25). */
  @IfPresent()
  @IsMongoId({ message: 'La unidad no es válida' })
  unidadId?: string;
}

/** POST /api/inquilinos: the admin loads a tenant in a sede, with or without unit. */
export class CreateInquilinoAdminDto extends CreateInquilinoDto {
  @IsMongoId({ message: 'La sede no es válida' })
  sedeId: string;

  @IfPresent()
  @IsMongoId({ message: 'La unidad no es válida' })
  unidadId?: string;
}

export class ListarInquilinosQuery {
  @IsOptional()
  @IsIn(['pendiente', 'confirmado'])
  estado?: 'pendiente' | 'confirmado';
}

export class LiberarInquilinoDto {
  @IfPresent()
  @Validate(FechaConstraint)
  fechaSalida?: string;
}

/**
 * SPEC 17: body of PATCH /inquilinos/:id/lectura-anterior. Only whitelisted here; the service
 * validates both fields with the spec messages (`Ingresá una lectura válida`, ...).
 */
export class CorregirLecturaAnteriorDto {
  @Allow()
  valor?: unknown;

  @Allow()
  motivo?: unknown;
}
