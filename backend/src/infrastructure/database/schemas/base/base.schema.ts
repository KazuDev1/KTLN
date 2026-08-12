import { Prop } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Schema as MongooseSchema, Types } from 'mongoose';

export function normalizeBson(value: unknown): unknown {
  if (value instanceof Types.Decimal128) return value.toString();
  if (Array.isArray(value)) return value.map(normalizeBson);
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(
      Object.entries(value).map(([key, item]) => [key, normalizeBson(item)]),
    );
  }
  return value;
}

export function configureSchema<T>(
  schema: MongooseSchema<T>,
): MongooseSchema<T> {
  schema.set('versionKey', false);
  schema.set('id', false);
  schema.set('toJSON', {
    transform: (_document, returned) => {
      delete returned._id;
      return normalizeBson(returned) as typeof returned;
    },
  });
  return schema;
}

export abstract class PublicDocument {
  @Prop({ default: randomUUID, index: true, required: true, unique: true })
  id!: string;

  createdAt!: Date;
  updatedAt!: Date;
}
