import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { haversineKm } from '../common/geo/geo.util';
import { CLOCK, EVENT_BUS, LISTING_READER, LISTING_WRITER, MATCH_REPOSITORY, ORGANIZATION_REPOSITORY } from '../common/tokens';
import { AuthUser, Organization } from '../domain/models';
import { Clock, EventBus, ListingFilter, ListingReader, ListingWriter, MatchRepository, OrganizationRepository } from '../domain/ports';
import { ListingViewMapper } from '../listings/listing-view.mapper';

/** UC-6: экспресс-проверка поступившего животного и подтверждение нахождения (FR6-1, FR6-2). */
@Injectable()
export class B2bService {
  constructor(
    @Inject(ORGANIZATION_REPOSITORY) private readonly organizations: OrganizationRepository,
    @Inject(LISTING_READER) private readonly reader: ListingReader,
    @Inject(LISTING_WRITER) private readonly writer: ListingWriter,
    @Inject(MATCH_REPOSITORY) private readonly matches: MatchRepository,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly mapper: ListingViewMapper,
  ) {}

  /** Поиск среди активных пропаж: по номеру чипа либо по виду животного в радиусе 5 км от организации. */
  async lookup(user: AuthUser, query: { chip?: string; speciesId?: number }) {
    const org = await this.requireVerifiedOrganization(user);
    if (!query.chip && !query.speciesId) throw new BadRequestException('Укажите номер чипа (chip) или вид животного (speciesId)');
    const filter: ListingFilter = { kind: 'lost', status: 'active' };
    if (query.chip) filter.chip = query.chip;
    else { filter.speciesId = query.speciesId; filter.center = org.point; filter.withinKm = 5; }
    const listings = await this.reader.search(filter);
    const views = await this.mapper.toViews(listings);
    return { total: views.length, items: views.map((v, i) => ({ ...v, distanceKm: Number(haversineKm(org.point, listings[i].point).toFixed(3)) })) };
  }

  async confirmFound(user: AuthUser, lostListingId: number) {
    const org = await this.requireVerifiedOrganization(user);
    const listing = await this.reader.findById(lostListingId);
    if (!listing || listing.kind !== 'lost') throw new NotFoundException('Объявление о пропаже не найдено');
    if (listing.status !== 'active') throw new ConflictException('Подтвердить можно только активное объявление');
    const now = this.clock.now();
    await this.writer.save({ ...listing, status: 'pet_found', closedAt: now, updatedAt: now });
    for (const match of await this.matches.findByListing(lostListingId)) {
      await this.matches.update({ ...match, status: 'confirmed', confirmedBy: user.id, confirmedAt: now });
    }
    await this.events.emit('listing.pet_found', { listingId: lostListingId, organization: { id: org.id, name: org.name, address: org.address, contactPhone: org.contactPhone } });
    return { listingId: lostListingId, status: 'pet_found', organization: { id: org.id, name: org.name, address: org.address, contactPhone: org.contactPhone } };
  }

  private async requireVerifiedOrganization(user: AuthUser): Promise<Organization> {
    const org = user.organizationId ? await this.organizations.findById(user.organizationId) : null;
    if (!org || org.verification !== 'verified') throw new ForbiddenException('Организация не прошла верификацию');
    return org;
  }
}
