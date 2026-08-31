import { Prop } from '@nestjs/mongoose';
import { Schema as MongooseSchema, Types } from 'mongoose';
import { generateCanonicalId } from '@common/utils/id-generator';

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
  createdAt!: Date;
  updatedAt!: Date;
}
