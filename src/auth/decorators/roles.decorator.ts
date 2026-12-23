import { SetMetadata } from '@nestjs/common';

export type Role = 'admin' | 'inquilino';

export const ROLES_KEY = 'roles';

/** Roles allowed on a controller or handler. Checked by `RolesGuard`, after `JwtAuthGuard`. */
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
