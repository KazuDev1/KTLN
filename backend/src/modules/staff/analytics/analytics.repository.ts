import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { type Connection } from 'mongoose';
import { type Doc, decimal, financialPipeline } from './analytics-aggregation';
@Injectable()
export class AnalyticsRepository {
  constructor(@InjectConnection() private readonly connection: Connection) {}
  collection(name: string) {
    return this.connection.db!.collection(name);
  }
  async aggregate<T extends Doc = Doc>(name: string, pipeline: Doc[]) {
    return this.collection(name)
      .aggregate<T>(pipeline, { maxTimeMS: 15_000, allowDiskUse: true })
      .toArray();
  }
  async sum(
    name: string,
    match: Doc,
    fields: string[],
    key: Doc | string,
    timestamp?: string,
  ) {
    const grouped: Doc = { _id: null, count: { $sum: 1 } };
    for (const field of fields) {
      grouped[field] = { $sum: `$${field}` };
      grouped[`${field}Missing`] = {
        $sum: {
          $cond: [
            { $or: [{ $eq: [`$${field}`, null] }, '$__analyticsConflict'] },
            1,
            0,
          ],
        },
      };
    }
    if (timestamp) grouped.last = { $max: `$${timestamp}` };
    const [row] = await this.aggregate(name, [
      ...financialPipeline(match, key, fields),
      {
        $set: Object.fromEntries(
          fields.map((field) => [field, decimal(field)]),
        ),
      },
      { $group: grouped },
    ]);
    return (
      row ?? {
        count: 0,
        ...Object.fromEntries(
          fields.flatMap((field) => [
            [field, '0'],
            [`${field}Missing`, 0],
          ]),
        ),
      }
    );
  }
}
