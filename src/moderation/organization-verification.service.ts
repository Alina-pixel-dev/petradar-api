import { ConflictException, Inject, Injectable, NotFoundException } from '@nestjs/common';
import { CLOCK, ORGANIZATION_REPOSITORY, USER_REPOSITORY } from '../common/tokens';
import { AuthUser } from '../domain/models';
import { Clock, OrganizationRepository, UserRepository } from '../domain/ports';

/** Верификация организаций (предусловие UC-6): отдельный класс по принципу SRP. */
@Injectable()
export class OrganizationVerificationService {
  constructor(
    @Inject(ORGANIZATION_REPOSITORY) private readonly organizations: OrganizationRepository,
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async listPending() {
    const items = await this.organizations.listPending();
    return { total: items.length, items: items.map((o) => ({ id: o.id, name: o.name, unp: o.unp, kind: o.kind, address: o.address, contactPhone: o.contactPhone })) };
  }

  async decide(admin: AuthUser, organizationId: number, decision: 'verified' | 'rejected') {
    const org = await this.organizations.findById(organizationId);
    if (!org) throw new NotFoundException('Организация не найдена');
    if (org.verification !== 'pending') throw new ConflictException('Заявка организации уже обработана');
    await this.organizations.save({ ...org, verification: decision, verifiedBy: admin.id, verifiedAt: this.clock.now() });
    for (const user of await this.users.findByOrganization(organizationId)) {
      await this.users.save({ ...user, status: decision === 'verified' ? 'active' : 'blocked' });
    }
    return { organizationId, verification: decision };
  }
}
