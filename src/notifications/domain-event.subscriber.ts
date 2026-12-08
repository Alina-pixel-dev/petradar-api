import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { EVENT_BUS, LISTING_READER, MATCH_REPOSITORY } from '../common/tokens';
import { EventBus, ListingReader, MatchRepository } from '../domain/ports';
import { MatchingService } from '../matching/matching.service';
import { NotificationService } from './notification.service';

/** Шаблон Observer: подписывает реакции системы на события предметной области. Публикаторы событий о подписчиках не знают. */
@Injectable()
export class DomainEventSubscriber implements OnModuleInit {
  constructor(
    @Inject(EVENT_BUS) private readonly bus: EventBus,
    @Inject(LISTING_READER) private readonly listings: ListingReader,
    @Inject(MATCH_REPOSITORY) private readonly matches: MatchRepository,
    private readonly matching: MatchingService,
    private readonly notifications: NotificationService,
  ) {}

  onModuleInit(): void {
    this.bus.subscribe('listing.approved', async ({ listingId }) => {
      await this.matching.runMatching(listingId);                                           // UC-5
      await this.notifyAuthor(listingId, 'Объявление опубликовано', 'Модератор одобрил объявление, поиск совпадений запущен.');
    });
    this.bus.subscribe('listing.rejected', ({ listingId, reason }) =>
      this.notifyAuthor(listingId, 'Объявление отклонено', `Причина: ${reason}`));
    this.bus.subscribe('payment.paid', async ({ listingId }) => {
      await this.matching.runMatching(listingId);                                           // радиус расширен до 20 км
      await this.notifyAuthor(listingId, 'Турбо-поиск активирован', 'Оплата получена, радиус поиска 20 км.');
    });
    this.bus.subscribe('match.created', async ({ matches }) => {                            // FR5-3, FR5-4
      for (const m of matches) {
        await this.notifyAuthor(m.lostListingId, 'Найдено возможное совпадение', `Расстояние ${m.distanceKm} км, коэффициент совпадения ${m.kMatch}.`);
        await this.matches.update({ ...m, status: 'notified' });
      }
    });
    this.bus.subscribe('listing.pet_found', ({ listingId, organization }) =>
      this.notifyAuthor(listingId, 'Ваш питомец найден', `${organization.name}, ${organization.address}, тел. ${organization.contactPhone}.`));
  }

  private async notifyAuthor(listingId: number, subject: string, text: string): Promise<void> {
    const listing = await this.listings.findById(listingId);
    if (listing) await this.notifications.notifyUser(listing.authorId, subject, text);
  }
}
