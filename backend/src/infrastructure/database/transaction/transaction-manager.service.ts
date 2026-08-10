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
      // Local MongoDB installations commonly run as a standalone server. A
      // session still works there, but `withTransaction` does not. Keep the
      // development flow usable while retaining real ACID transactions for a
      // replica set or mongos deployment.
      if (await this.isStandaloneServer()) {
        return await callback(session);
      }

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

  private async isStandaloneServer(): Promise<boolean> {
    const database = this.connection.db;
    if (!database) return false;
    const hello = await database.admin().command({ hello: 1 });
    return !hello.setName && hello.msg !== 'isdbgrid';
  }
}
