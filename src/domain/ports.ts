import { GeoPoint } from '../common/geo/geo.util';
import {
  Breed, Color, Decision, Listing, ListingKind, ListingStatus, MatchResult, Organization, Payment, Photo, Species, Tariff, UploadedFile, User,
} from './models';

type New<T extends { id: number }> = Omit<T, 'id'>;

/* ---------- Репозитории (шаблон Repository). Интерфейсы узкие (принцип ISP). ---------- */
export interface UserRepository {
  create(u: New<User>): Promise<User>;
  findByEmail(email: string): Promise<User | null>;
  findById(id: number): Promise<User | null>;
  findByOrganization(organizationId: number): Promise<User[]>;
  save(u: User): Promise<User>;
}
export interface OrganizationRepository {
  create(o: New<Organization>): Promise<Organization>;
  findById(id: number): Promise<Organization | null>;
  listPending(): Promise<Organization[]>;
  save(o: Organization): Promise<Organization>;
}
export interface ListingFilter {
  kind?: ListingKind; status?: ListingStatus; speciesId?: number; chip?: string;
  center?: GeoPoint; withinKm?: number; authorId?: number; limit?: number;
}
export interface ListingReader {
  findById(id: number): Promise<Listing | null>;
  search(filter: ListingFilter): Promise<Listing[]>;
  findOpposite(source: Listing): Promise<Listing[]>;
  queue(): Promise<Listing[]>;
}
export interface ListingWriter {
  create(l: New<Listing>): Promise<Listing>;
  save(l: Listing): Promise<Listing>;
}
export interface PhotoRepository { add(p: New<Photo>): Promise<Photo>; listByListing(listingId: number): Promise<Photo[]>; }
export interface DecisionRepository { insert(d: New<Decision>): Promise<Decision>; }
export interface MatchRepository {
  save(m: New<MatchResult>): Promise<MatchResult>;
  update(m: MatchResult): Promise<MatchResult>;
  findByListing(listingId: number): Promise<MatchResult[]>;
}
export interface PaymentRepository {
  create(p: New<Payment>): Promise<Payment>;
  findByTransaction(transactionId: string): Promise<Payment | null>;
  save(p: Payment): Promise<Payment>;
}
export interface TariffRepository { findByCode(code: string): Promise<Tariff | null>; findById(id: number): Promise<Tariff | null>; }
export interface ReferenceData { species: Species[]; breeds: Breed[]; colors: Color[]; }
export interface ReferenceRepository { all(): Promise<ReferenceData>; }

/* ---------- Порты внешних возможностей (шаблон Adapter) ---------- */
export interface PasswordHasher { hash(plain: string): Promise<string>; verify(plain: string, hash: string): Promise<boolean>; }
export interface TokenPayload { sub: number; role: string; orgId: number | null; iat: number; exp: number; }
export interface TokenService { sign(payload: Omit<TokenPayload, 'iat' | 'exp'>): string; verify(token: string): TokenPayload | null; }
export interface PaymentGateway {
  createInvoice(payment: Payment): string;
  verify(body: unknown, signature: string): boolean;
}
export interface PhotoStorage { put(file: UploadedFile): Promise<string>; }
export interface NotificationChannel { readonly name: string; send(to: User, subject: string, text: string): Promise<void>; }
export interface Clock { now(): Date; }

/* ---------- Шина событий (шаблон Observer) ---------- */
export type EventHandler = (payload: any) => Promise<void> | void;
export interface EventBus { subscribe(type: string, handler: EventHandler): void; emit(type: string, payload: unknown): Promise<void>; }

/* ---------- Стратегия оценки совпадения (шаблон Strategy) ---------- */
export interface ScoreInput { source: Listing; candidate: Listing; distanceKm: number; radiusKm: number; deltaHours: number; }
export interface ScoreComponent { readonly weight: number; score(input: ScoreInput): number; }
