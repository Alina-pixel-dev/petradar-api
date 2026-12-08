import { BadRequestException } from '@nestjs/common';
import { ReferenceData } from '../domain/ports';
import { UploadedFile } from '../domain/models';
import { CreateListingDto } from './dto';

export const MAX_PHOTOS = 5;
export const MAX_PHOTO_BYTES = 10 * 1024 * 1024;
const MIME = ['image/jpeg', 'image/png'];

/** Единая проверка входных данных для объявлений о пропаже и находке (принцип DRY). Возвращает разобранную дату события. */
export function validateListingInput(dto: CreateListingDto, files: UploadedFile[], reference: ReferenceData, now: Date): Date {
  const errors: string[] = [];
  const lat = Number(dto.lat), lon = Number(dto.lon);
  const eventAt = new Date(dto.eventAt);
  if (!reference.breeds.some((b) => b.id === Number(dto.breedId))) errors.push('breedId: неизвестная порода');
  if (!reference.colors.some((c) => c.id === Number(dto.colorId))) errors.push('colorId: неизвестный окрас');
  if (Number.isNaN(eventAt.getTime())) errors.push('eventAt: некорректная дата');
  else if (eventAt.getTime() > now.getTime() + 5 * 60_000) errors.push('eventAt: дата не может быть в будущем');
  if (!(lat >= -90 && lat <= 90) || !(lon >= -180 && lon <= 180)) errors.push('lat, lon: некорректные координаты');
  if (dto.chipNumber !== undefined && !/^\d{15}$/.test(dto.chipNumber)) errors.push('chipNumber: 15 цифр');
  if (files.length === 0) errors.push('photos: приложите минимум одну фотографию');
  if (files.length > MAX_PHOTOS) errors.push(`photos: не более ${MAX_PHOTOS} файлов`);
  if (files.some((f) => !MIME.includes(f.mimetype) || f.size > MAX_PHOTO_BYTES)) errors.push('photos: допустимы JPEG и PNG размером до 10 Мб');
  if (errors.length > 0) throw new BadRequestException(errors.join('; '));
  return eventAt;
}
