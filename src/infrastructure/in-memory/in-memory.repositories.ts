import { Injectable } from '@nestjs/common';
import { haversineKm } from '../../common/geo/geo.util';
import { Decision, Listing, MatchResult, Organization, Payment, Photo, Tariff, User } from '../../domain/models';
import {
  DecisionRepository, ListingFilter, ListingReader, ListingWriter, MatchRepository, OrganizationRepository, PaymentRepository,
  PhotoRepository, ReferenceData, ReferenceRepository, TariffRepository, UserRepository,
} from '../../domain/ports';
import { InMemoryDatabase } from './in-memory-database';

/** Общая логика таблицы: вставка с автоинкрементом и замена записи (принцип DRY). Возвращаются копии записей. */
abstract class InMemoryTable<T extends { id: number }> {
  protected constructor(protected readonly db: InMemoryDatabase, private readonly name: string, protected readonly rows: T[]) {}
  protected insertRow(data: Omit<T, 'id'>): T {
    const row = { ...data, id: this.db.nextId(this.name) } as T;
    this.rows.push(row);
    return { ...row };
  }
  protected replaceRow(row: T): T {
    const index = this.rows.findIndex((r) => r.id === row.id);
    if (index < 0) throw new Error(`Запись ${this.name}#${row.id} не найдена`);
    this.rows[index] = { ...row };
    return { ...row };
  }
  protected byId(id: number): T | null {
    const row = this.rows.find((r) => r.id === id);
    return row ? { ...row } : null;
  }
}

@Injectable()
export class InMemoryUserRepository extends InMemoryTable<User> implements UserRepository {
  constructor(db: InMemoryDatabase) { super(db, 'users', db.users); }
  async create(u: Omit<User, 'id'>) { return this.insertRow(u); }
  async findByEmail(email: string) { const r = this.rows.find((u) => u.email.toLowerCase() === email.toLowerCase()); return r ? { ...r } : null; }
  async findById(id: number) { return this.byId(id); }
  async findByOrganization(organizationId: number) { return this.rows.filter((u) => u.organizationId === organizationId).map((u) => ({ ...u })); }
  async save(u: User) { return this.replaceRow(u); }
}

@Injectable()
export class InMemoryOrganizationRepository extends InMemoryTable<Organization> implements OrganizationRepository {
  constructor(db: InMemoryDatabase) { super(db, 'organizations', db.organizations); }
  async create(o: Omit<Organization, 'id'>) { return this.insertRow(o); }
  async findById(id: number) { return this.byId(id); }
  async listPending() { return this.rows.filter((o) => o.verification === 'pending').map((o) => ({ ...o })); }
  async save(o: Organization) { return this.replaceRow(o); }
}

@Injectable()
export class InMemoryListingRepository extends InMemoryTable<Listing> implements ListingReader, ListingWriter {
  constructor(db: InMemoryDatabase) { super(db, 'listings', db.listings); }
  async create(l: Omit<Listing, 'id'>) { return this.insertRow(l); }
  async save(l: Listing) { return this.replaceRow(l); }
  async findById(id: number) { return this.byId(id); }

  async search(f: ListingFilter): Promise<Listing[]> {
    const speciesOf = (breedId: number) => this.db.breeds.find((b) => b.id === breedId)?.speciesId;
    return this.rows
      .filter((l) => (f.kind ? l.kind === f.kind : true))
      .filter((l) => (f.status ? l.status === f.status : true))
      .filter((l) => (f.authorId ? l.authorId === f.authorId : true))
      .filter((l) => (f.chip ? l.chipNumber === f.chip : true))
      .filter((l) => (f.speciesId ? speciesOf(l.breedId) === f.speciesId : true))
      .filter((l) => (f.center && f.withinKm !== undefined ? haversineKm(f.center, l.point) <= f.withinKm : true))
      .sort((a, b) => b.createdAt.getTime() - a.createdAt.getTime())
      .slice(0, f.limit ?? 200)
      .map((l) => ({ ...l }));
  }

  async findOpposite(source: Listing): Promise<Listing[]> {
    const speciesOf = (breedId: number) => this.db.breeds.find((b) => b.id === breedId)?.speciesId;
    return this.rows
      .filter((c) => c.kind !== source.kind && c.status === 'active' && speciesOf(c.breedId) === speciesOf(source.breedId))
      .filter((c) => haversineKm(source.point, c.point) <= source.radiusKm)
      .map((c) => ({ ...c }));
  }

  async queue() { return this.rows.filter((l) => l.status === 'pending_moderation').sort((a, b) => a.createdAt.getTime() - b.createdAt.getTime()).map((l) => ({ ...l })); }
}

@Injectable()
export class InMemoryPhotoRepository extends InMemoryTable<Photo> implements PhotoRepository {
  constructor(db: InMemoryDatabase) { super(db, 'photos', db.photos); }
  async add(p: Omit<Photo, 'id'>) { return this.insertRow(p); }
  async listByListing(listingId: number) { return this.rows.filter((p) => p.listingId === listingId).map((p) => ({ ...p })); }
}

@Injectable()
export class InMemoryDecisionRepository extends InMemoryTable<Decision> implements DecisionRepository {
  constructor(db: InMemoryDatabase) { super(db, 'decisions', db.decisions); }
  async insert(d: Omit<Decision, 'id'>) { return this.insertRow(d); }
}

@Injectable()
export class InMemoryMatchRepository extends InMemoryTable<MatchResult> implements MatchRepository {
  constructor(db: InMemoryDatabase) { super(db, 'matches', db.matches); }
  async save(m: Omit<MatchResult, 'id'>) { return this.insertRow(m); }
  async update(m: MatchResult) { return this.replaceRow(m); }
  async findByListing(listingId: number) { return this.rows.filter((m) => m.lostListingId === listingId || m.foundListingId === listingId).map((m) => ({ ...m })); }
}

@Injectable()
export class InMemoryPaymentRepository extends InMemoryTable<Payment> implements PaymentRepository {
  constructor(db: InMemoryDatabase) { super(db, 'payments', db.payments); }
  async create(p: Omit<Payment, 'id'>) { return this.insertRow(p); }
  async findByTransaction(transactionId: string) { const r = this.rows.find((p) => p.transactionId === transactionId); return r ? { ...r } : null; }
  async save(p: Payment) { return this.replaceRow(p); }
}

@Injectable()
export class InMemoryTariffRepository implements TariffRepository {
  constructor(private readonly db: InMemoryDatabase) {}
  async findByCode(code: string): Promise<Tariff | null> { const t = this.db.tariffs.find((x) => x.code === code); return t ? { ...t } : null; }
  async findById(id: number): Promise<Tariff | null> { const t = this.db.tariffs.find((x) => x.id === id); return t ? { ...t } : null; }
}

@Injectable()
export class InMemoryReferenceRepository implements ReferenceRepository {
  constructor(private readonly db: InMemoryDatabase) {}
  async all(): Promise<ReferenceData> { return { species: [...this.db.species], breeds: [...this.db.breeds], colors: [...this.db.colors] }; }
}
