import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';
import { isValidObjectId } from 'mongoose';

/** Rejects route ids that are not 24-character hex ObjectIds with 400. */
@Injectable()
export class ParseObjectIdPipe implements PipeTransform<string, string> {
  transform(value: string): string {
    if (!/^[0-9a-fA-F]{24}$/.test(value) || !isValidObjectId(value)) {
      throw new BadRequestException('Id inválido');
    }
    return value;
  }
}
