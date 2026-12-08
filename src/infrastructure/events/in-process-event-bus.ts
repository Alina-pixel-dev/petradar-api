import { Injectable, Logger } from '@nestjs/common';
import { EventBus, EventHandler } from '../../domain/ports';

/** Шаблон Observer: издатель не знает подписчиков, ошибка одного подписчика не прерывает остальных. */
@Injectable()
export class InProcessEventBus implements EventBus {
  private readonly handlers = new Map<string, EventHandler[]>();
  private readonly logger = new Logger('EventBus');

  subscribe(type: string, handler: EventHandler): void {
    this.handlers.set(type, [...(this.handlers.get(type) ?? []), handler]);
  }

  async emit(type: string, payload: unknown): Promise<void> {
    for (const handler of this.handlers.get(type) ?? []) {
      try {
        await handler(payload);
      } catch (error) {
        this.logger.error(`Ошибка обработчика события ${type}: ${(error as Error).message}`);
      }
    }
  }
}
