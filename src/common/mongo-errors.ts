/** Mongo error raised when a write breaks a unique index. */
export interface DuplicateKeyError {
  code: 11000;
  keyPattern?: Record<string, unknown>;
}

export function isDuplicateKey(error: unknown): error is DuplicateKeyError {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 11000
  );
}

/** True when the duplicate-key error comes from the index on `field`. */
export function isDuplicateKeyOn(error: unknown, field: string): boolean {
  return isDuplicateKey(error) && field in (error.keyPattern ?? {});
}
