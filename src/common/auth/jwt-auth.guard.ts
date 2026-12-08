import { CanActivate, ExecutionContext, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { TOKEN_SERVICE } from '../tokens';
import { TokenService } from '../../domain/ports';

/** Принцип SRP: гвард только аутентифицирует запрос по заголовку Authorization: Bearer. */
@Injectable()
export class JwtAuthGuard implements CanActivate {
  constructor(@Inject(TOKEN_SERVICE) private readonly tokens: TokenService) {}

  canActivate(context: ExecutionContext): boolean {
    const request = context.switchToHttp().getRequest();
    const header: string | undefined = request.headers?.authorization;
    if (!header || !header.startsWith('Bearer ')) throw new UnauthorizedException('Требуется авторизация');
    const payload = this.tokens.verify(header.slice(7));
    if (!payload) throw new UnauthorizedException('Маркер доступа недействителен или истёк');
    request.user = { id: payload.sub, role: payload.role, organizationId: payload.orgId };
    return true;
  }
}
