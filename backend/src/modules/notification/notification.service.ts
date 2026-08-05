import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { Notification } from '@infra/database/schemas/database.schemas';

@Injectable()
export class NotificationService {
  constructor(
    @InjectModel(Notification.name)
    private readonly notifications: Model<Notification>,
  ) {}

  list(userId: string) {
    return this.notifications.find({ userId }).sort({ createdAt: -1 }).exec();
  }

  async create(userId: string, title: string, body: string) {
    return this.notifications.create({ body, title, userId });
  }

  async markRead(userId: string, id: string) {
    const result = await this.notifications.updateOne(
      { id, userId },
      { $set: { readAt: new Date() } },
    );
    return { count: result.modifiedCount };
  }
}
