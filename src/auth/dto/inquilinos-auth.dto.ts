import { Transform } from 'class-transformer';
import {
  IsEmail,
  IsMongoId,
  IsNotEmpty,
  IsString,
  Length,
  MaxLength,
} from 'class-validator';
import { MAX_DNI, MAX_NOMBRE } from '../../inquilinos/dto/inquilino.dto';

export const MIN_PASSWORD = 8;
/** bcrypt only reads the first 72 bytes. */
export const MAX_PASSWORD = 72;

const trim = ({ value }: { value: unknown }): unknown =>
  typeof value === 'string' ? value.trim() : value;

/** Fields shared by both registrations (password and Google). */
class DatosPersonalesDto {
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

  @IsMongoId({ message: 'La sede no es válida' })
  sedeId: string;
}

export class RegistroInquilinoDto extends DatosPersonalesDto {
  @Transform(trim)
  @IsEmail({}, { message: 'El correo no es válido' })
  email: string;

  @IsString()
  @Length(MIN_PASSWORD, MAX_PASSWORD, {
    message: `La contraseña debe tener entre ${MIN_PASSWORD} y ${MAX_PASSWORD} caracteres`,
  })
  password: string;
}

export class RegistroGoogleDto extends DatosPersonalesDto {
  @IsString()
  @IsNotEmpty()
  registroToken: string;
}

export class LoginInquilinoDto {
  @Transform(trim)
  @IsEmail({}, { message: 'El correo no es válido' })
  email: string;

  @IsString()
  @IsNotEmpty({ message: 'La contraseña es obligatoria' })
  @MaxLength(MAX_PASSWORD)
  password: string;
}

export class GoogleLoginDto {
  @IsString()
  @IsNotEmpty()
  credential: string;
}
