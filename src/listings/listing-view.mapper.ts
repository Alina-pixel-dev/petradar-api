import { Inject, Injectable } from '@nestjs/common';
import { AppConfig } from '../common/config/app-config';
import { APP_CONFIG, PHOTO_REPOSITORY, REFERENCE_REPOSITORY } from '../common/tokens';
import { Listing } from '../domain/models';
import { PhotoRepository, ReferenceRepository } from '../domain/ports';

export interface ListingView {
  id: number; kind: string; status: string; species: string; breed: string; color: string; sex: string;
  petName: string | null; specialMarks: string | null; hasChip: boolean; chipNumber?: string | null;
  eventAt: string; location: { lat: number; lon: number }; addressText: string | null; radiusKm: number; isTurbo: boolean;
  photos: Array<{ url: string; isMain: boolean }>; createdAt: string;
}

/** Единственное место преобразования сущности в представление API (принципы SRP, DRY). */
@Injectable()
export class ListingViewMapper {
  constructor(
    @Inject(REFERENCE_REPOSITORY) private readonly reference: ReferenceRepository,
    @Inject(PHOTO_REPOSITORY) private readonly photos: PhotoRepository,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async toViews(listings: Listing[], includePrivate = false): Promise<ListingView[]> {
    const ref = await this.reference.all();
    const views: ListingView[] = [];
    for (const l of listings) {
      const breed = ref.breeds.find((b) => b.id === l.breedId);
      const photos = await this.photos.listByListing(l.id);
      views.push({
        id: l.id, kind: l.kind, status: l.status,
        species: ref.species.find((s) => s.id === breed?.speciesId)?.name ?? '', breed: breed?.name ?? '',
        color: ref.colors.find((c) => c.id === l.colorId)?.name ?? '', sex: l.sex, petName: l.petName, specialMarks: l.specialMarks,
        hasChip: l.chipNumber !== null, ...(includePrivate ? { chipNumber: l.chipNumber } : {}),
        eventAt: l.eventAt.toISOString(), location: { lat: l.point.lat, lon: l.point.lon }, addressText: l.addressText,
        radiusKm: l.radiusKm, isTurbo: l.radiusKm === 20,
        photos: photos.map((p) => ({ url: `${this.config.publicBaseUrl}/uploads/${p.storageKey}`, isMain: p.isMain })), createdAt: l.createdAt.toISOString(),
      });
    }
    return views;
  }
}
