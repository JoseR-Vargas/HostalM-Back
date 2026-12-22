import { UserSchema } from './user.schema';

describe('User schema', () => {
  it('does not require a password (Google-only tenant accounts)', () => {
    expect(UserSchema.path('password').isRequired).toBeFalsy();
  });

  it('keeps admin as the default role', () => {
    expect(UserSchema.path('role').options.default).toBe('admin');
  });

  it('keeps googleId and dniNormalizado unique only when present', () => {
    expect(UserSchema.indexes()).toEqual(
      expect.arrayContaining([
        [
          { googleId: 1 },
          expect.objectContaining({
            unique: true,
            partialFilterExpression: { googleId: { $type: 'string' } },
          }),
        ],
        [
          { dniNormalizado: 1 },
          expect.objectContaining({
            unique: true,
            partialFilterExpression: { dniNormalizado: { $type: 'string' } },
          }),
        ],
      ]),
    );
  });
});
