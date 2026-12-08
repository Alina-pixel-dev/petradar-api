import { Injectable } from '@nestjs/common';
import * as bcrypt from 'bcryptjs';
import { PasswordHasher } from '../../domain/ports';

/** Хеширование паролей алгоритмом BCrypt, cost = 12 (NFR-Q-3). */
@Injectable()
export class BcryptPasswordHasher implements PasswordHasher {
  hash(plain: string): Promise<string> { return bcrypt.hash(plain, 12); }
  verify(plain: string, hash: string): Promise<boolean> { return bcrypt.compare(plain, hash); }
}
