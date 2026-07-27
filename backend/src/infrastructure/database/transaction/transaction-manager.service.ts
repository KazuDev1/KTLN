import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ClientSession, Connection } from 'mongoose';

export type TransactionClient = ClientSession;

@Injectable()
export class TransactionManagerService {
  constructor(@InjectConnection() private readonly connection: Connection) {}

  async runInTransaction<T>(
    callback: (session: TransactionClient) => Promise<T>,
  ): Promise<T> {
    const session = await this.connection.startSession();
    try {
      let result: T | undefined;
      await session.withTransaction(async () => {
        result = await callback(session);
      });
      if (result === undefined) {
        throw new Error('MongoDB transaction completed without a result');
      }
      return result;
    } finally {
      await session.endSession();
    }
  }
}
