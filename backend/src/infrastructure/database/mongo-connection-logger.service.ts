import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { Connection, ConnectionStates } from 'mongoose';

@Injectable()
export class MongoConnectionLogger implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger('MongoDB');
  private readonly onConnected = () => this.logger.log('MongoDB connected');
  private readonly onDisconnected = () =>
    this.logger.warn('MongoDB disconnected');
  private readonly onError = (error: Error) =>
    this.logger.error(`MongoDB connection failed: ${error.message}`);

  constructor(@InjectConnection() private readonly connection: Connection) {}

  onModuleInit(): void {
    this.connection.on('connected', this.onConnected);
    this.connection.on('disconnected', this.onDisconnected);
    this.connection.on('error', this.onError);
    if (this.connection.readyState === ConnectionStates.connected) {
      this.onConnected();
    }
  }

  onModuleDestroy(): void {
    this.connection.off('connected', this.onConnected);
    this.connection.off('disconnected', this.onDisconnected);
    this.connection.off('error', this.onError);
  }
}
