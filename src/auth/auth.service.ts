import { BadRequestException, ConflictException, ForbiddenException, Inject, Injectable, UnauthorizedException } from '@nestjs/common';
import { AppConfig } from '../common/config/app-config';
import { APP_CONFIG, CLOCK, ORGANIZATION_REPOSITORY, PASSWORD_HASHER, TOKEN_SERVICE, USER_REPOSITORY } from '../common/tokens';
import { AccountStatus, Role } from '../domain/models';
import { Clock, OrganizationRepository, PasswordHasher, TokenService, UserRepository } from '../domain/ports';
import { LoginDto, RegisterDto } from './dto';

const EMAIL = /^\S+@\S+\.\S+$/;
const PHONE = /^\+375\d{9}$/;

/** Регистрация и вход (BR-3). Все зависимости внедряются через конструктор (DI) и описаны абстракциями (DIP). */
@Injectable()
export class AuthService {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(ORGANIZATION_REPOSITORY) private readonly organizations: OrganizationRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(TOKEN_SERVICE) private readonly tokens: TokenService,
    @Inject(CLOCK) private readonly clock: Clock,
    @Inject(APP_CONFIG) private readonly config: AppConfig,
  ) {}

  async register(dto: RegisterDto) {
    const errors = this.validate(dto);
    if (errors.length > 0) throw new BadRequestException(errors.join('; '));
    if (await this.users.findByEmail(dto.email)) throw new ConflictException('Email уже зарегистрирован');

    const now = this.clock.now();
    let organizationId: number | null = null;
    let role: Role = 'user';
    let status: AccountStatus = 'active';
    if (dto.accountType === 'b2b') {
      const org = await this.organizations.create({
        name: dto.orgName!, unp: dto.unp!, kind: dto.orgKind!, address: dto.address!, point: { lat: dto.lat!, lon: dto.lon! },
        contactPhone: dto.orgPhone ?? dto.phone, verification: 'pending', verifiedBy: null, verifiedAt: null, createdAt: now,
      });
      organizationId = org.id; role = 'b2b_staff'; status = 'pending';
    }
    const user = await this.users.create({
      email: dto.email.trim().toLowerCase(), passwordHash: await this.hasher.hash(dto.password), lastName: dto.lastName, firstName: dto.firstName,
      phone: dto.phone, role, status, organizationId, consentAt: now, createdAt: now,
    });
    return { id: user.id, email: user.email, role: user.role, status: user.status, organizationId };
  }

  async login(dto: LoginDto) {
    const user = await this.users.findByEmail(dto.email ?? '');
    if (!user || !(await this.hasher.verify(dto.password ?? '', user.passwordHash))) throw new UnauthorizedException('Неверный email или пароль');
    if (user.status === 'pending') throw new ForbiddenException('Аккаунт организации ожидает верификации модератором');
    if (user.status === 'blocked') throw new ForbiddenException('Аккаунт заблокирован');
    const accessToken = this.tokens.sign({ sub: user.id, role: user.role, orgId: user.organizationId });
    return { accessToken, tokenType: 'Bearer' as const, expiresIn: this.config.jwtTtlSec, role: user.role };
  }

  private validate(dto: RegisterDto): string[] {
    const errors: string[] = [];
    if (!['user', 'b2b'].includes(dto.accountType)) errors.push('accountType: допустимы user и b2b');
    if (!EMAIL.test(dto.email ?? '')) errors.push('email: некорректный адрес');
    if (!/^(?=.*\d).{8,}$/.test(dto.password ?? '')) errors.push('password: не менее 8 символов и одна цифра');
    if (!dto.lastName?.trim() || !dto.firstName?.trim()) errors.push('lastName, firstName: обязательные поля');
    if (!PHONE.test(dto.phone ?? '')) errors.push('phone: формат +375XXXXXXXXX');
    if (dto.consent !== true) errors.push('consent: необходимо согласие на обработку персональных данных');
    if (dto.accountType === 'b2b') {
      if (!dto.orgName?.trim()) errors.push('orgName: обязательное поле');
      if (!/^\d{9}$/.test(dto.unp ?? '')) errors.push('unp: 9 цифр');
      if (!['shelter', 'clinic'].includes(dto.orgKind as string)) errors.push('orgKind: допустимы shelter и clinic');
      if (!dto.address?.trim()) errors.push('address: обязательное поле');
      if (typeof dto.lat !== 'number' || typeof dto.lon !== 'number') errors.push('lat, lon: координаты организации');
    }
    return errors;
  }
}
