import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Notification } from './schemas/notification.schema';

@Injectable()
export class NotificationService {
  constructor(
    @InjectModel(Notification.name)
    private readonly notifications: Model<Notification>,
  ) {}

  list(userId: string) {
    return this.notifications.find({ userId }).sort({ createdAt: -1 }).exec();
  }

  async create(
    userId: string,
    title: string,
    body: string,
    type: string = 'SYSTEM',
    data: Record<string, unknown> | null = null,
  ) {
    return this.notifications.create({ body, title, userId, type, data });
  }

  async createOnce(
    deduplicationKey: string,
    userId: string,
    title: string,
    body: string,
    type = 'SYSTEM',
    data: Record<string, unknown> | null = null,
  ) {
    try {
      return await this.notifications
        .findOneAndUpdate(
          { deduplicationKey },
          {
            $setOnInsert: { deduplicationKey, userId, title, body, type, data },
          },
          { upsert: true, returnDocument: 'after' },
        )
        .exec();
    } catch (error) {
      if ((error as { code?: number })?.code !== 11000) throw error;
      return this.notifications.findOne({ deduplicationKey }).exec();
    }
  }

  async markRead(userId: string, id: string) {
    const result = await this.notifications.updateOne(
      { id, userId },
      { $set: { readAt: new Date() } },
    );
    return { count: result.modifiedCount };
  }

  async markAllRead(userId: string) {
    const result = await this.notifications.updateMany(
      { userId, readAt: null },
      { $set: { readAt: new Date() } },
    );
    return { count: result.modifiedCount };
  }
}
