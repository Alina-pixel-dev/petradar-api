import { Inject, Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { mkdir, writeFile } from 'fs/promises';
import { join } from 'path';
import { AppConfig } from '../../common/config/app-config';
import { APP_CONFIG } from '../../common/tokens';
import { UploadedFile } from '../../domain/models';
import { PhotoStorage } from '../../domain/ports';

const EXTENSIONS: Record<string, string> = { 'image/jpeg': '.jpg', 'image/png': '.png' };

/** Хранение фотографий в каталоге сервера; в базе данных остаётся только ключ файла. */
@Injectable()
export class LocalFileStorage implements PhotoStorage {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  async put(file: UploadedFile): Promise<string> {
    const key = `${randomUUID()}${EXTENSIONS[file.mimetype] ?? ''}`;
    await mkdir(this.config.uploadDir, { recursive: true });
    await writeFile(join(this.config.uploadDir, key), file.buffer);
    return key;
  }
}
