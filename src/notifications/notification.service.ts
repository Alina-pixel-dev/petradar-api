import { Inject, Injectable, Logger } from '@nestjs/common';
import { NOTIFICATION_CHANNELS, USER_REPOSITORY } from '../common/tokens';
import { NotificationChannel, UserRepository } from '../domain/ports';

/** Рассылка уведомлений по всем подключённым каналам (Push, Email). Новый канал добавляется без изменения класса (OCP). */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger('NotificationService');
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(NOTIFICATION_CHANNELS) private readonly channels: NotificationChannel[],
  ) {}

  async notifyUser(userId: number, subject: string, text: string): Promise<void> {
    const user = await this.users.findById(userId);
    if (!user) return;
    for (const channel of this.channels) {
      try { await channel.send(user, subject, text); } catch (e) { this.logger.error(`Канал ${channel.name}: ${(e as Error).message}`); }
    }
  }
}
