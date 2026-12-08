import { Inject, Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { AppConfig } from '../../common/config/app-config';
import { APP_CONFIG, CLOCK } from '../../common/tokens';
import { Clock, TokenPayload, TokenService } from '../../domain/ports';

/** Маркер доступа в формате JWT (HS256). Подпись проверяется в постоянном времени. */
@Injectable()
export class HmacTokenService implements TokenService {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig, @Inject(CLOCK) private readonly clock: Clock) {}

  sign(payload: Omit<TokenPayload, 'iat' | 'exp'>): string {
    const iat = Math.floor(this.clock.now().getTime() / 1000);
    const body: TokenPayload = { ...payload, iat, exp: iat + this.config.jwtTtlSec };
    const head = this.encode({ alg: 'HS256', typ: 'JWT' });
    const data = `${head}.${this.encode(body)}`;
    return `${data}.${this.signature(data)}`;
  }

  verify(token: string): TokenPayload | null {
    const parts = token.split('.');
    if (parts.length !== 3) return null;
    const expected = Buffer.from(this.signature(`${parts[0]}.${parts[1]}`));
    const given = Buffer.from(parts[2]);
    if (expected.length !== given.length || !timingSafeEqual(expected, given)) return null;
    try {
      const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8')) as TokenPayload;
      return payload.exp * 1000 > this.clock.now().getTime() ? payload : null;
    } catch {
      return null;
    }
  }

  private encode(value: unknown): string { return Buffer.from(JSON.stringify(value)).toString('base64url'); }
  private signature(data: string): string { return createHmac('sha256', this.config.jwtSecret).update(data).digest('base64url'); }
}
