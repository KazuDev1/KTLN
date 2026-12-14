import { Injectable, Logger, OnModuleInit } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { ClientSession, Connection } from 'mongoose';

export type TransactionClient = ClientSession;

@Injectable()
export class TransactionManagerService implements OnModuleInit {
  private standalone?: Promise<boolean>;

  constructor(@InjectConnection() private readonly connection: Connection) {
    this.connection.on('disconnected', () => {
      this.standalone = undefined;
    });
  }

  async onModuleInit(): Promise<void> {
    await this.isStandaloneServer();
  }

  async runInTransaction<T>(
    callback: (session: TransactionClient) => Promise<T>,
  ): Promise<T> {
    const standalone = await this.isStandaloneServer();
    const session = await this.connection.startSession();
    try {
      if (standalone) {
        return await callback(session);
      }

      let result!: T;
      await session.withTransaction(async () => {
        result = await callback(session);
      });
      return result;
    } finally {
      await session.endSession();
    }
  }

  private async isStandaloneServer(): Promise<boolean> {
    const database = this.connection.db;
    if (!database)
      throw new Error('MongoDB is unavailable for transaction checks');
    // Share the in-flight probe across concurrent transactions on this connection.
    this.standalone ??= database
      .admin()
      .command({ hello: 1 })
      .then((hello) => {
        if (hello.setName || hello.msg === 'isdbgrid') return false;
        if (
          process.env.NODE_ENV !== 'development' ||
          process.env.ALLOW_STANDALONE_MONGO_DEV !== 'true'
        ) {
          throw new Error(
            'MongoDB transactions require a replica set or mongos. Standalone is allowed only with NODE_ENV=development and ALLOW_STANDALONE_MONGO_DEV=true.',
          );
        }
        Logger.warn(
          'Development MongoDB is running without transactions',
          TransactionManagerService.name,
        );
        return true;
      })
      .catch((error) => {
        this.standalone = undefined;
        throw error;
      });
    return this.standalone;
  }
}
