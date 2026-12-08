import { Inject, Injectable } from '@nestjs/common';
import { Pool } from 'pg';
import { PG_POOL } from '../../common/tokens';
import { Decision, Listing, MatchResult, Organization, Payment, Photo, Tariff, User } from '../../domain/models';
import {
  DecisionRepository, ListingFilter, ListingReader, ListingWriter, MatchRepository, OrganizationRepository, PaymentRepository,
  PhotoRepository, ReferenceData, ReferenceRepository, TariffRepository, UserRepository,
} from '../../domain/ports';

/** Общий доступ к пулу соединений (принцип DRY). Схема БД описана в лабораторной работе № 7. */
abstract class PgBase {
  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}
  protected async rows<T = any>(sql: string, params: unknown[] = []): Promise<T[]> { return (await this.pool.query(sql, params)).rows as T[]; }
  protected async one<T = any>(sql: string, params: unknown[] = []): Promise<T | null> { return (await this.rows<T>(sql, params))[0] ?? null; }
}

const USER = 'user_id AS id, email, password_hash, last_name, first_name, phone, role, status, organization_id, consent_at, created_at';
const toUser = (r: any): User => ({ id: r.id, email: r.email, passwordHash: r.password_hash, lastName: r.last_name, firstName: r.first_name, phone: r.phone, role: r.role, status: r.status, organizationId: r.organization_id, consentAt: r.consent_at, createdAt: r.created_at });

@Injectable()
export class PgUserRepository extends PgBase implements UserRepository {
  async create(u: Omit<User, 'id'>) {
    const r = await this.one(`INSERT INTO app_user (email, password_hash, last_name, first_name, phone, role, status, organization_id, consent_at, created_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING ${USER}`, [u.email, u.passwordHash, u.lastName, u.firstName, u.phone, u.role, u.status, u.organizationId, u.consentAt, u.createdAt]);
    return toUser(r);
  }
  async findByEmail(email: string) { const r = await this.one(`SELECT ${USER} FROM app_user WHERE lower(email) = lower($1)`, [email]); return r && toUser(r); }
  async findById(id: number) { const r = await this.one(`SELECT ${USER} FROM app_user WHERE user_id = $1`, [id]); return r && toUser(r); }
  async findByOrganization(organizationId: number) { return (await this.rows(`SELECT ${USER} FROM app_user WHERE organization_id = $1`, [organizationId])).map(toUser); }
  async save(u: User) { await this.rows('UPDATE app_user SET status = $2 WHERE user_id = $1', [u.id, u.status]); return u; }
}

const ORG = 'organization_id AS id, name, unp, org_kind, address, ST_Y(location) AS lat, ST_X(location) AS lon, contact_phone, verification, verified_by, verified_at, created_at';
const toOrg = (r: any): Organization => ({ id: r.id, name: r.name, unp: r.unp, kind: r.org_kind, address: r.address, point: { lat: r.lat, lon: r.lon }, contactPhone: r.contact_phone, verification: r.verification, verifiedBy: r.verified_by, verifiedAt: r.verified_at, createdAt: r.created_at });

@Injectable()
export class PgOrganizationRepository extends PgBase implements OrganizationRepository {
  async create(o: Omit<Organization, 'id'>) {
    const r = await this.one(`INSERT INTO organization (name, unp, org_kind, address, location, contact_phone, verification, created_at)
      VALUES ($1,$2,$3,$4,ST_SetSRID(ST_MakePoint($6,$5),4326),$7,$8,$9) RETURNING ${ORG}`, [o.name, o.unp, o.kind, o.address, o.point.lat, o.point.lon, o.contactPhone, o.verification, o.createdAt]);
    return toOrg(r);
  }
  async findById(id: number) { const r = await this.one(`SELECT ${ORG} FROM organization WHERE organization_id = $1`, [id]); return r && toOrg(r); }
  async listPending() { return (await this.rows(`SELECT ${ORG} FROM organization WHERE verification = 'pending' ORDER BY created_at`)).map(toOrg); }
  async save(o: Organization) { await this.rows('UPDATE organization SET verification = $2, verified_by = $3, verified_at = $4 WHERE organization_id = $1', [o.id, o.verification, o.verifiedBy, o.verifiedAt]); return o; }
}

const LST = 'listing_id AS id, kind, author_id, breed_id, color_id, sex, pet_name, special_marks, chip_number, event_at, ST_Y(location) AS lat, ST_X(location) AS lon, address_text, radius_km, status, created_at, updated_at, closed_at';
const toListing = (r: any): Listing => ({ id: Number(r.id), kind: r.kind, authorId: r.author_id, breedId: r.breed_id, colorId: r.color_id, sex: r.sex, petName: r.pet_name, specialMarks: r.special_marks, chipNumber: r.chip_number, eventAt: r.event_at, point: { lat: r.lat, lon: r.lon }, addressText: r.address_text, radiusKm: r.radius_km, status: r.status, createdAt: r.created_at, updatedAt: r.updated_at, closedAt: r.closed_at });

@Injectable()
export class PgListingRepository extends PgBase implements ListingReader, ListingWriter {
  async create(l: Omit<Listing, 'id'>) {
    const r = await this.one(`INSERT INTO listing (kind, author_id, breed_id, color_id, sex, pet_name, special_marks, chip_number, event_at, location, address_text, radius_km, status, created_at, updated_at, closed_at)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,ST_SetSRID(ST_MakePoint($11,$10),4326),$12,$13,$14,$15,$16,$17) RETURNING ${LST}`,
      [l.kind, l.authorId, l.breedId, l.colorId, l.sex, l.petName, l.specialMarks, l.chipNumber, l.eventAt, l.point.lat, l.point.lon, l.addressText, l.radiusKm, l.status, l.createdAt, l.updatedAt, l.closedAt]);
    return toListing(r);
  }
  async save(l: Listing) {
    await this.rows('UPDATE listing SET status = $2, radius_km = $3, closed_at = $4, updated_at = $5 WHERE listing_id = $1', [l.id, l.status, l.radiusKm, l.closedAt, l.updatedAt]);
    return l;
  }
  async findById(id: number) { const r = await this.one(`SELECT ${LST} FROM listing WHERE listing_id = $1`, [id]); return r && toListing(r); }

  async search(f: ListingFilter) {
    const where: string[] = []; const params: unknown[] = [];
    const add = (cond: string, ...values: unknown[]) => { params.push(...values); where.push(cond.replace(/\$(\d)/g, (_m, i) => `$${params.length - values.length + Number(i)}`)); };
    if (f.kind) add('kind = $1', f.kind);
    if (f.status) add('status = $1', f.status);
    if (f.authorId) add('author_id = $1', f.authorId);
    if (f.chip) add('chip_number = $1', f.chip);
    if (f.speciesId) add('breed_id IN (SELECT breed_id FROM breed WHERE species_id = $1)', f.speciesId);
    if (f.center && f.withinKm !== undefined) add('ST_DWithin(location::geography, ST_SetSRID(ST_MakePoint($2,$1),4326)::geography, $3)', f.center.lat, f.center.lon, f.withinKm * 1000);
    params.push(f.limit ?? 200);
    return (await this.rows(`SELECT ${LST} FROM listing ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY created_at DESC LIMIT $${params.length}`, params)).map(toListing);
  }

  /** Встречные объявления того же вида в радиусе R: запрос использует GiST-индекс по location::geography (NFR-Q-1). */
  async findOpposite(s: Listing) {
    return (await this.rows(`SELECT c.listing_id AS id, c.kind, c.author_id, c.breed_id, c.color_id, c.sex, c.pet_name, c.special_marks, c.chip_number, c.event_at,
        ST_Y(c.location) AS lat, ST_X(c.location) AS lon, c.address_text, c.radius_km, c.status, c.created_at, c.updated_at, c.closed_at
      FROM listing src
      JOIN breed sb ON sb.breed_id = src.breed_id
      JOIN listing c ON c.kind <> src.kind AND c.status = 'active'
      JOIN breed cb ON cb.breed_id = c.breed_id AND cb.species_id = sb.species_id
      WHERE src.listing_id = $1 AND ST_DWithin(c.location::geography, src.location::geography, src.radius_km * 1000)`, [s.id])).map(toListing);
  }
  async queue() { return (await this.rows(`SELECT ${LST} FROM listing WHERE status = 'pending_moderation' ORDER BY created_at`)).map(toListing); }
}

@Injectable()
export class PgPhotoRepository extends PgBase implements PhotoRepository {
  private static readonly COLS = 'photo_id AS id, listing_id, storage_key, mime_type, size_bytes, is_main, uploaded_at';
  private static map = (r: any): Photo => ({ id: Number(r.id), listingId: Number(r.listing_id), storageKey: r.storage_key, mimeType: r.mime_type, sizeBytes: r.size_bytes, isMain: r.is_main, uploadedAt: r.uploaded_at });
  async add(p: Omit<Photo, 'id'>) {
    return PgPhotoRepository.map(await this.one(`INSERT INTO listing_photo (listing_id, storage_key, mime_type, size_bytes, is_main, uploaded_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${PgPhotoRepository.COLS}`, [p.listingId, p.storageKey, p.mimeType, p.sizeBytes, p.isMain, p.uploadedAt]));
  }
  async listByListing(listingId: number) { return (await this.rows(`SELECT ${PgPhotoRepository.COLS} FROM listing_photo WHERE listing_id = $1 ORDER BY photo_id`, [listingId])).map(PgPhotoRepository.map); }
}

@Injectable()
export class PgDecisionRepository extends PgBase implements DecisionRepository {
  async insert(d: Omit<Decision, 'id'>) {
    const r = await this.one('INSERT INTO moderation_decision (listing_id, moderator_id, verdict, reject_reason, decided_at) VALUES ($1,$2,$3,$4,$5) RETURNING decision_id', [d.listingId, d.moderatorId, d.verdict, d.rejectReason, d.decidedAt]);
    return { ...d, id: Number(r.decision_id) };
  }
}

const MATCH = 'match_id AS id, lost_listing_id, found_listing_id, distance_km, k_match, status, confirmed_by, confirmed_at, created_at';
const toMatch = (r: any): MatchResult => ({ id: Number(r.id), lostListingId: Number(r.lost_listing_id), foundListingId: Number(r.found_listing_id), distanceKm: Number(r.distance_km), kMatch: Number(r.k_match), status: r.status, confirmedBy: r.confirmed_by, confirmedAt: r.confirmed_at, createdAt: r.created_at });

@Injectable()
export class PgMatchRepository extends PgBase implements MatchRepository {
  async save(m: Omit<MatchResult, 'id'>) {
    return toMatch(await this.one(`INSERT INTO match_result (lost_listing_id, found_listing_id, distance_km, k_match, status, created_at) VALUES ($1,$2,$3,$4,$5,$6) RETURNING ${MATCH}`, [m.lostListingId, m.foundListingId, m.distanceKm, m.kMatch, m.status, m.createdAt]));
  }
  async update(m: MatchResult) { await this.rows('UPDATE match_result SET status = $2, confirmed_by = $3, confirmed_at = $4 WHERE match_id = $1', [m.id, m.status, m.confirmedBy, m.confirmedAt]); return m; }
  async findByListing(listingId: number) { return (await this.rows(`SELECT ${MATCH} FROM match_result WHERE lost_listing_id = $1 OR found_listing_id = $1`, [listingId])).map(toMatch); }
}

const PAY = 'payment_id AS id, listing_id, tariff_id, transaction_id, amount, currency, status, created_at, paid_at';
const toPayment = (r: any): Payment => ({ id: Number(r.id), listingId: Number(r.listing_id), tariffId: r.tariff_id, transactionId: r.transaction_id, amount: Number(r.amount), currency: r.currency.trim(), status: r.status, createdAt: r.created_at, paidAt: r.paid_at });

@Injectable()
export class PgPaymentRepository extends PgBase implements PaymentRepository {
  async create(p: Omit<Payment, 'id'>) {
    return toPayment(await this.one(`INSERT INTO payment (listing_id, tariff_id, transaction_id, amount, currency, status, created_at) VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING ${PAY}`, [p.listingId, p.tariffId, p.transactionId, p.amount, p.currency, p.status, p.createdAt]));
  }
  async findByTransaction(transactionId: string) { const r = await this.one(`SELECT ${PAY} FROM payment WHERE transaction_id = $1`, [transactionId]); return r && toPayment(r); }
  async save(p: Payment) { await this.rows('UPDATE payment SET status = $2, paid_at = $3 WHERE payment_id = $1', [p.id, p.status, p.paidAt]); return p; }
}

const toTariff = (r: any): Tariff => ({ id: r.id, code: r.code, title: r.title, radiusKm: r.radius_km, price: Number(r.price), currency: r.currency.trim() });

@Injectable()
export class PgTariffRepository extends PgBase implements TariffRepository {
  async findByCode(code: string) { const r = await this.one('SELECT tariff_id AS id, code, title, radius_km, price, currency FROM tariff WHERE code = $1', [code]); return r && toTariff(r); }
  async findById(id: number) { const r = await this.one('SELECT tariff_id AS id, code, title, radius_km, price, currency FROM tariff WHERE tariff_id = $1', [id]); return r && toTariff(r); }
}

@Injectable()
export class PgReferenceRepository extends PgBase implements ReferenceRepository {
  async all(): Promise<ReferenceData> {
    const [species, breeds, colors] = await Promise.all([
      this.rows('SELECT species_id AS id, name FROM species ORDER BY species_id'),
      this.rows('SELECT breed_id AS id, species_id, name FROM breed ORDER BY breed_id'),
      this.rows('SELECT color_id AS id, name FROM coat_color ORDER BY color_id'),
    ]);
    return { species, breeds: breeds.map((b: any) => ({ id: b.id, speciesId: b.species_id, name: b.name })), colors };
  }
}
