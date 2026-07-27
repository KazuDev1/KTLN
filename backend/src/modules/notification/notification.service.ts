import { Injectable } from '@nestjs/common';
import { PrismaService } from '@infra/database/prisma.service';

@Injectable()
export class NotificationService {
  constructor(private readonly prisma: PrismaService) {}

  list(userId: string) {
    return this.prisma.notification.findMany({
      orderBy: { createdAt: 'desc' },
      where: { userId },
    });
  }

  markRead(userId: string, id: string) {
    return this.prisma.notification.updateMany({
      data: { readAt: new Date() },
      where: { id, userId },
    });
  }
}
