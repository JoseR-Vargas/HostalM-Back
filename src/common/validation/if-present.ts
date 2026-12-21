import { ValidateIf } from 'class-validator';

/**
 * PATCH fields may be omitted, but an explicit `null` is validated (and rejected) like any other value.
 * `@IsOptional()` would skip `null` too and let it reach the service.
 */
export const IfPresent = () =>
  ValidateIf((_object: object, value: unknown) => value !== undefined);
