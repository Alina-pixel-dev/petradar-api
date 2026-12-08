import { ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { AppConfig } from '../common/config/app-config';
import { haversineKm } from '../common/geo/geo.util';
import { APP_CONFIG, EVENT_BUS, LISTING_READER, MATCH_REPOSITORY, CLOCK } from '../common/tokens';
import { AuthUser, MatchResult } from '../domain/models';
import { Clock, EventBus, ListingReader, MatchRepository } from '../domain/ports';
import { ListingViewMapper } from '../listings/listing-view.mapper';
import { MatchScorer } from './score-components';

/** UC-5: геопространственный анализ и поиск совпадений (BR-4…BR-6, FR5-1…FR5-3). */
@Injectable()
export class MatchingService {
  constructor(
    @Inject(LISTING_READER) private readonly listings: ListingReader,
    @Inject(MATCH_REPOSITORY) private readonly matches: MatchRepository,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
    private readonly scorer: MatchScorer,
    private readonly mapper: ListingViewMapper,
  ) {}

  async runMatching(listingId: number): Promise<MatchResult[]> {
    const source = await this.listings.findById(listingId);
    if (!source || source.status !== 'active') return [];
    const known = new Set((await this.matches.findByListing(source.id)).map((m) => `${m.lostListingId}:${m.foundListingId}`));
    const created: MatchResult[] = [];
    for (const candidate of await this.listings.findOpposite(source)) {
      const [lost, found] = source.kind === 'lost' ? [source, candidate] : [candidate, source];
      if (known.has(`${lost.id}:${found.id}`)) continue;                        // повторный запуск не создаёт дубликатов
      const distanceKm = haversineKm(source.point, candidate.point);             // BR-5
      const deltaHours = (found.eventAt.getTime() - lost.eventAt.getTime()) / 3_600_000;
      const kMatch = this.scorer.score({ source, candidate, distanceKm, radiusKm: source.radiusKm, deltaHours });   // BR-6
      if (kMatch >= this.config.scoring.threshold) {                              // FR5-3
        created.push(await this.matches.save({
          lostListingId: lost.id, foundListingId: found.id, distanceKm: Number(distanceKm.toFixed(3)), kMatch: Number(kMatch.toFixed(3)),
          status: 'new', confirmedBy: null, confirmedAt: null, createdAt: this.clock.now(),
        }));
      }
    }
    if (created.length > 0) await this.events.emit('match.created', { matches: created });
    return created;
  }

  /** Совпадения по объявлению: доступны автору объявления (FR5-3). */
  async listForOwner(user: AuthUser, listingId: number) {
    const listing = await this.listings.findById(listingId);
    if (!listing) throw new NotFoundException('Объявление не найдено');
    if (listing.authorId !== user.id && user.role !== 'admin') throw new ForbiddenException('Совпадения доступны только автору объявления');
    const items = [];
    for (const m of await this.matches.findByListing(listingId)) {
      const counterpart = await this.listings.findById(m.lostListingId === listingId ? m.foundListingId : m.lostListingId);
      if (counterpart) items.push({ matchId: m.id, kMatch: m.kMatch, distanceKm: m.distanceKm, status: m.status, listing: (await this.mapper.toViews([counterpart]))[0] });
    }
    return { total: items.length, items };
  }
}
