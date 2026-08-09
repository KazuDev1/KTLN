import {
  DATABASE_MODELS,
  RefreshToken,
  RefreshTokenSchema,
  User,
  UserSchema,
} from './database.schemas';

describe('canonical customer model registration', () => {
  it('registers one User model for the users collection', () => {
    expect(
      DATABASE_MODELS.filter((model) => model.name === User.name),
    ).toHaveLength(1);
    expect(UserSchema.get('collection')).toBe('users');
  });

  it('registers one RefreshToken model for the refresh_tokens collection', () => {
    expect(
      DATABASE_MODELS.filter((model) => model.name === RefreshToken.name),
    ).toHaveLength(1);
    expect(RefreshTokenSchema.get('collection')).toBe('refresh_tokens');
  });
});
