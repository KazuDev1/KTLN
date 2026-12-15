import { EventEmitter } from 'node:events';
import { TransactionManagerService } from './transaction-manager.service';

function fixture(hello: object = { isWritablePrimary: true }) {
  const command = jest.fn().mockResolvedValue(hello);
  const session = {
    withTransaction: jest.fn(async (work: () => Promise<unknown>) => work()),
    endSession: jest.fn(),
  };
  const connection = Object.assign(new EventEmitter(), {
    db: { admin: () => ({ command }) },
    startSession: jest.fn().mockResolvedValue(session),
  });
  const manager = new TransactionManagerService(connection as never);
  return { manager, session, command, connection };
}

describe('Mongo transaction requirements', () => {
  const original = process.env;
  beforeEach(() => {
    process.env = {
      ...original,
      NODE_ENV: 'development',
      ALLOW_STANDALONE_MONGO_DEV: 'false',
    };
  });
  afterEach(() => {
    process.env = original;
  });

  it('stops at startup and before financial work on standalone by default', async () => {
    const { manager, connection } = fixture();
    const work = jest.fn();
    await expect(manager.onModuleInit()).rejects.toThrow('replica set');
    await expect(manager.runInTransaction(work)).rejects.toThrow('replica set');
    expect(work).not.toHaveBeenCalled();
    expect(connection.startSession).not.toHaveBeenCalled();
  });

  it('limits non-transactional sessions to explicit local development', async () => {
    process.env.ALLOW_STANDALONE_MONGO_DEV = 'true';
    const { manager, session } = fixture();
    await manager.onModuleInit();
    await expect(manager.runInTransaction(async () => 7)).resolves.toEqual(7);
    expect(session.withTransaction).not.toHaveBeenCalled();
    expect(session.endSession).toHaveBeenCalledTimes(1);
    process.env.NODE_ENV = 'production';
    await expect(fixture().manager.onModuleInit()).rejects.toThrow(
      'replica set',
    );
  });

  it.each([{ setName: 'rs0' }, { msg: 'isdbgrid' }])(
    'uses transactions for %j and rechecks on reconnect',
    async (hello) => {
      const { manager, connection, command, session } = fixture(hello);
      await manager.onModuleInit();
      await expect(
        manager.runInTransaction(async () => {
          throw new Error('abort');
        }),
      ).rejects.toThrow('abort');
      expect(session.withTransaction).toHaveBeenCalledTimes(1);
      expect(session.endSession).toHaveBeenCalledTimes(1);
      connection.emit('disconnected');
      command.mockResolvedValueOnce({ isWritablePrimary: true });
      await expect(manager.runInTransaction(jest.fn())).rejects.toThrow(
        'replica set',
      );
    },
  );
});
