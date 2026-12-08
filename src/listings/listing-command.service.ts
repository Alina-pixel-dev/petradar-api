import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CLOCK, EVENT_BUS, LISTING_READER, LISTING_WRITER, PHOTO_REPOSITORY, PHOTO_STORAGE, REFERENCE_REPOSITORY } from '../common/tokens';
import { AuthUser, ListingKind, UploadedFile } from '../domain/models';
import { Clock, EventBus, ListingReader, ListingWriter, PhotoRepository, PhotoStorage, ReferenceRepository } from '../domain/ports';
import { CreateListingDto } from './dto';
import { ListingView, ListingViewMapper } from './listing-view.mapper';
import { validateListingInput } from './listing-validation';

/** Принцип SRP: только операции изменения объявлений (команды). Чтение вынесено в ListingQueryService. */
@Injectable()
export class ListingCommandService {
  constructor(
    @Inject(LISTING_READER) private readonly reader: ListingReader,
    @Inject(LISTING_WRITER) private readonly writer: ListingWriter,
    @Inject(PHOTO_REPOSITORY) private readonly photos: PhotoRepository,
    @Inject(PHOTO_STORAGE) private readonly storage: PhotoStorage,
    @Inject(REFERENCE_REPOSITORY) private readonly reference: ReferenceRepository,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly mapper: ListingViewMapper,
  ) {}

  /** UC-1. Радиус более 5 км принудительно ограничивается: 20 км доступны только после оплаты Турбо-поиска (BR-2). */
  createLost(user: AuthUser, dto: CreateListingDto, files: UploadedFile[]): Promise<ListingView> {
    return this.create('lost', user, dto, files, Math.min(Number(dto.radiusKm ?? 5), 5));
  }

  /** UC-4 (волонтёр, очевидец) и сохранение находки сотрудником организации в UC-6. */
  createFound(user: AuthUser, dto: CreateListingDto, files: UploadedFile[]): Promise<ListingView> {
    return this.create('found', user, dto, files, 5);
  }

  /** BR-7: объявление закрывается по отметке владельца о возвращении питомца домой. */
  async closeReturnedHome(user: AuthUser, listingId: number): Promise<ListingView> {
    const listing = await this.reader.findById(listingId);
    if (!listing) throw new NotFoundException('Объявление не найдено');
    if (listing.authorId !== user.id) throw new ForbiddenException('Закрыть объявление может только его автор');
    if (!['active', 'pet_found'].includes(listing.status)) throw new ConflictException('Закрыть можно только опубликованное объявление');
    const now = this.clock.now();
    const saved = await this.writer.save({ ...listing, status: 'closed', closedAt: now, updatedAt: now });
    return (await this.mapper.toViews([saved], true))[0];
  }

  /** Общая часть создания объявления (принцип DRY): проверка, сохранение, загрузка фото, событие. */
  private async create(kind: ListingKind, user: AuthUser, dto: CreateListingDto, files: UploadedFile[], radiusKm: number): Promise<ListingView> {
    const now = this.clock.now();
    const eventAt = validateListingInput(dto, files, await this.reference.all(), now);
    const listing = await this.writer.create({
      kind, authorId: user.id, breedId: Number(dto.breedId), colorId: Number(dto.colorId), sex: dto.sex ?? 'unknown',
      petName: dto.petName ?? null, specialMarks: dto.specialMarks ?? null, chipNumber: dto.chipNumber ?? null, eventAt,
      point: { lat: Number(dto.lat), lon: Number(dto.lon) }, addressText: dto.addressText ?? null, radiusKm,
      status: 'pending_moderation', createdAt: now, updatedAt: now, closedAt: null,
    });
    for (const [index, file] of files.entries()) {
      await this.photos.add({ listingId: listing.id, storageKey: await this.storage.put(file), mimeType: file.mimetype, sizeBytes: file.size, isMain: index === 0, uploadedAt: now });
    }
    await this.events.emit('listing.submitted', { listingId: listing.id });
    return (await this.mapper.toViews([listing], true))[0];
  }
}
