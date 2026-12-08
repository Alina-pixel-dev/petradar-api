import { BadRequestException, ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CLOCK, DECISION_REPOSITORY, EVENT_BUS, LISTING_READER, LISTING_WRITER, PHOTO_REPOSITORY } from '../common/tokens';
import { AuthUser } from '../domain/models';
import { Clock, DecisionRepository, EventBus, ListingReader, ListingWriter, PhotoRepository } from '../domain/ports';
import { ListingViewMapper } from '../listings/listing-view.mapper';
import { DecisionDto } from './dto';

/** UC-7: очередь модерации и решение модератора (FR7-1…FR7-3). */
@Injectable()
export class ModerationService {
  constructor(
    @Inject(LISTING_READER) private readonly reader: ListingReader,
    @Inject(LISTING_WRITER) private readonly writer: ListingWriter,
    @Inject(PHOTO_REPOSITORY) private readonly photos: PhotoRepository,
    @Inject(DECISION_REPOSITORY) private readonly decisions: DecisionRepository,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly mapper: ListingViewMapper,
  ) {}

  async queue() {
    const items = await this.mapper.toViews(await this.reader.queue(), true);
    return { total: items.length, items };
  }

  async decide(moderator: AuthUser, listingId: number, dto: DecisionDto) {
    const reason = dto.reason?.trim() ?? null;
    if (!['approved', 'rejected'].includes(dto.verdict)) throw new BadRequestException('verdict: допустимы approved и rejected');
    if (dto.verdict === 'rejected' && !reason) throw new BadRequestException('Укажите причину отклонения');   // FR7-3
    const listing = await this.reader.findById(listingId);
    if (!listing) throw new NotFoundException('Объявление не найдено');
    if (listing.status !== 'pending_moderation') throw new ConflictException('Объявление уже обработано модератором');
    if (dto.verdict === 'approved' && (await this.photos.listByListing(listingId)).length === 0) {
      throw new BadRequestException('Нельзя опубликовать объявление без фотографии');
    }
    const now = this.clock.now();
    await this.decisions.insert({ listingId, moderatorId: moderator.id, verdict: dto.verdict, rejectReason: dto.verdict === 'rejected' ? reason : null, decidedAt: now });
    const status = dto.verdict === 'approved' ? 'active' : 'rejected';
    await this.writer.save({ ...listing, status, updatedAt: now });
    await this.events.emit(dto.verdict === 'approved' ? 'listing.approved' : 'listing.rejected', { listingId, reason });
    return { listingId, verdict: dto.verdict, status };
  }
}
