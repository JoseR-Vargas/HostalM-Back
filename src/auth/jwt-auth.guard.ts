import { Injectable } from '@nestjs/common';
import { AuthGuard } from '@nestjs/passport';

/** Requires a valid admin JWT (`Authorization: Bearer <token>`). */
@Injectable()
export class JwtAuthGuard extends AuthGuard('jwt') {}
