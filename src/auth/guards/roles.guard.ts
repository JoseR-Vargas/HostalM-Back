import {
  CanActivate,
  ExecutionContext,
  ForbiddenException,
  Injectable,
} from '@nestjs/common';
import { Reflector } from '@nestjs/core';
import { ROLES_KEY, Role } from '../decorators/roles.decorator';
import { IS_PUBLIC_KEY } from './jwt-auth.guard';

export const FORBIDDEN_MESSAGE = 'No tenés permiso para esta acción';

/**
 * Runs after `JwtAuthGuard`: the token's `role` must be one of `@Roles(...)`.
 * Public handlers and handlers without `@Roles` are not checked.
 */
@Injectable()
export class RolesGuard implements CanActivate {
  constructor(private readonly reflector: Reflector) {}

  canActivate(context: ExecutionContext): boolean {
    const targets = [context.getHandler(), context.getClass()];
    if (this.reflector.getAllAndOverride<boolean>(IS_PUBLIC_KEY, targets)) {
      return true;
    }
    const roles = this.reflector.getAllAndOverride<Role[] | undefined>(
      ROLES_KEY,
      targets,
    );
    if (!roles?.length) return true;

    const user = context
      .switchToHttp()
      .getRequest<{ user?: { role?: unknown } }>().user;
    if (typeof user?.role === 'string' && roles.includes(user.role as Role)) {
      return true;
    }
    throw new ForbiddenException(FORBIDDEN_MESSAGE);
  }
}
