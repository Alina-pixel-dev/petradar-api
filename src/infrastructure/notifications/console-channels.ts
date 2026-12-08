import { Injectable, Logger } from '@nestjs/common';
import { User } from '../../domain/models';
import { NotificationChannel } from '../../domain/ports';

/** Канал Email. Точка подключения SMTP-шлюза (SI-3): здесь отправка журналируется. */
@Injectable()
export class ConsoleEmailChannel implements NotificationChannel {
  readonly name = 'email';
  private readonly logger = new Logger('EmailChannel');
  async send(to: User, subject: string, text: string): Promise<void> { this.logger.log(`Email → ${to.email}: ${subject} — ${text}`); }
}

/** Канал Push. Точка подключения Firebase Cloud Messaging (SI-3): здесь отправка журналируется. */
@Injectable()
export class ConsolePushChannel implements NotificationChannel {
  readonly name = 'push';
  private readonly logger = new Logger('PushChannel');
  async send(to: User, subject: string, text: string): Promise<void> { this.logger.log(`Push → user#${to.id}: ${subject} — ${text}`); }
}
