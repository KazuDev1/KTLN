export interface PasswordHasher {
  compare(plainText: string, passwordHash: string): Promise<boolean>;
  hash(plainText: string): Promise<string>;
}

export const PASSWORD_HASHER = Symbol('PASSWORD_HASHER');
