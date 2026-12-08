import { Inject, Injectable, NotFoundException } from '@nestjs/common';
import { LISTING_READER } from '../common/tokens';
import { AuthUser } from '../domain/models';
import { ListingFilter, ListingReader } from '../domain/ports';
import { SearchListingsQuery } from './dto';
import { ListingView, ListingViewMapper } from './listing-view.mapper';

/** Принцип SRP и ISP: только чтение, поэтому зависит лишь от интерфейса ListingReader. */
@Injectable()
export class ListingQueryService {
  constructor(@Inject(LISTING_READER) private readonly reader: ListingReader, private readonly mapper: ListingViewMapper) {}

  /** UC-3: активные метки пропаж и находок, фильтры по типу, виду и радиусу вокруг точки (FR3-1…FR3-3). */
  async search(query: SearchListingsQuery): Promise<{ total: number; items: ListingView[] }> {
    const filter: ListingFilter = { status: 'active', kind: query.kind, speciesId: query.speciesId, limit: query.limit };
    if (query.lat !== undefined && query.lon !== undefined) { filter.center = { lat: query.lat, lon: query.lon }; filter.withinKm = query.radiusKm ?? 5; }
    const items = await this.mapper.toViews(await this.reader.search(filter));
    return { total: items.length, items };
  }

  async getPublic(id: number): Promise<ListingView> {
    const listing = await this.reader.findById(id);
    if (!listing || !['active', 'pet_found'].includes(listing.status)) throw new NotFoundException('Объявление не найдено');
    return (await this.mapper.toViews([listing]))[0];
  }

  /** Объявления текущего пользователя во всех статусах (включая номер чипа). */
  async listMine(user: AuthUser): Promise<{ total: number; items: ListingView[] }> {
    const items = await this.mapper.toViews(await this.reader.search({ authorId: user.id }), true);
    return { total: items.length, items };
  }
}
