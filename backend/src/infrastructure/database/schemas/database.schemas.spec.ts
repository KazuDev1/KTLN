import { DATABASE_MODELS } from './database.schemas';

import { AuditLog, AuditLogSchema } from './audit';
import { Schema, Types, model } from 'mongoose';
import { configureSchema, normalizeBson } from './base/base.schema';

describe('canonical customer model registration', () => {
  it('has valid models', () => {
    expect(DATABASE_MODELS).toEqual([
      { name: AuditLog.name, schema: AuditLogSchema },
    ]);
  });
});

describe('public document serialization', () => {
  it('normalizes nested decimals without losing precision or changing dates', () => {
    const createdAt = new Date('2026-10-23T00:00:00Z');
    const amount = Types.Decimal128.fromString('9007199254740993.12');
    const value = { createdAt, items: [{ amount }], absent: null };
    expect(normalizeBson(value)).toEqual({
      createdAt,
      items: [{ amount: '9007199254740993.12' }],
      absent: null,
    });
    expect(value.items[0].amount).toBe(amount);
    expect((normalizeBson(value) as typeof value).createdAt).toBe(createdAt);
  });

  it('removes only the internal identifier when producing public JSON', () => {
    const schema = new Schema({ id: String, amount: Schema.Types.Decimal128 });
    expect(configureSchema(schema)).toBe(schema);
    expect(schema.options.versionKey).toBe(false);
    expect(schema.options.id).toBe(false);
    const Document = model('CleanCodeSerializationFixture', schema);
    const result = new Document({ id: 'public-id', amount: '123.45' }).toJSON();
    expect(result).toEqual({ id: 'public-id', amount: '123.45' });
  });
});
