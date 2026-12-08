import { Inject, Injectable, OnModuleInit } from '@nestjs/common';
import { CLOCK, ORGANIZATION_REPOSITORY, PASSWORD_HASHER, USER_REPOSITORY } from '../../common/tokens';
import { Clock, OrganizationRepository, PasswordHasher, UserRepository } from '../../domain/ports';

/** Демонстрационные учётные записи для режима STORAGE=memory (совпадают с прототипом интерфейса). */
@Injectable()
export class DemoDataSeeder implements OnModuleInit {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(ORGANIZATION_REPOSITORY) private readonly organizations: OrganizationRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async onModuleInit(): Promise<void> {
    const now = this.clock.now();
    const org = await this.organizations.create({ name: 'Приют «Лапа помощи»', unp: '123456789', kind: 'shelter', address: 'Могилёв, ул. Ленинская, 14', point: { lat: 53.9, lon: 30.33 }, contactPhone: '+375291112233', verification: 'verified', verifiedBy: null, verifiedAt: now, createdAt: now });
    const base = { lastName: 'Демо', firstName: 'Пользователь', phone: '+375291234567', status: 'active' as const, consentAt: now, createdAt: now };
    await this.users.create({ ...base, email: 'owner@petradar.by', passwordHash: await this.hasher.hash('user12345'), role: 'user', organizationId: null });
    await this.users.create({ ...base, email: 'lapa@shelter.by', passwordHash: await this.hasher.hash('b2b12345'), role: 'b2b_staff', organizationId: org.id });
    await this.users.create({ ...base, email: 'admin@petradar.by', passwordHash: await this.hasher.hash('admin12345'), role: 'admin', organizationId: null });
  }
}
