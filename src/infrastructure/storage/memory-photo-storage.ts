import { Injectable } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { UploadedFile } from '../../domain/models';
import { PhotoStorage } from '../../domain/ports';

/** Хранилище в памяти: подстановка вместо LocalFileStorage (принцип LSP) в тестах. */
@Injectable()
export class MemoryPhotoStorage implements PhotoStorage {
  readonly files = new Map<string, Buffer>();
  async put(file: UploadedFile): Promise<string> {
    const key = randomUUID();
    this.files.set(key, file.buffer);
    return key;
  }
}
