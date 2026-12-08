import { createHmac } from 'crypto';
import { rejects as assertRejects } from 'node:assert/strict';
import { AuthController } from '../src/auth/auth.controller';
import { AuthService } from '../src/auth/auth.service';
import { B2bController } from '../src/b2b/b2b.controller';
import { B2bService } from '../src/b2b/b2b.service';
import { AppConfig, loadConfig } from '../src/common/config/app-config';
import { JwtAuthGuard } from '../src/common/auth/jwt-auth.guard';
import { RolesGuard } from '../src/common/auth/roles.guard';
import { AuthUser, User, UploadedFile } from '../src/domain/models';
import { Clock, NotificationChannel, PasswordHasher, ScoreComponent } from '../src/domain/ports';
import { InProcessEventBus } from '../src/infrastructure/events/in-process-event-bus';
import { InMemoryDatabase } from '../src/infrastructure/in-memory/in-memory-database';
import * as Mem from '../src/infrastructure/in-memory/in-memory.repositories';
import { BePaidAdapter } from '../src/infrastructure/payments/bepaid.adapter';
import { HmacTokenService } from '../src/infrastructure/security/hmac-token.service';
import { MemoryPhotoStorage } from '../src/infrastructure/storage/memory-photo-storage';
import { ListingCommandService } from '../src/listings/listing-command.service';
import { ListingQueryService } from '../src/listings/listing-query.service';
import { ListingViewMapper } from '../src/listings/listing-view.mapper';
import { ListingsController } from '../src/listings/listings.controller';
import { MatchingController } from '../src/matching/matching.controller';
import { MatchingService } from '../src/matching/matching.service';
import { MatchScorer, SpatialScore, TemporalScore, TextScore } from '../src/matching/score-components';
import { ModerationController } from '../src/moderation/moderation.controller';
import { ModerationService } from '../src/moderation/moderation.service';
import { OrganizationVerificationService } from '../src/moderation/organization-verification.service';
import { DomainEventSubscriber } from '../src/notifications/domain-event.subscriber';
import { NotificationService } from '../src/notifications/notification.service';
import { PaymentService } from '../src/payments/payment.service';
import { PaymentsController } from '../src/payments/payments.controller';

/** Хешер-заглушка (шаблон DI/LSP): подменяет BCrypt, чтобы тесты были быстрыми. */
export class FakeHasher implements PasswordHasher {
  async hash(p: string) { return `hash:${p}`; }
  async verify(p: string, h: string) { return h === `hash:${p}`; }
}
export class MutableClock implements Clock { constructor(public current = new Date('2026-11-30T12:00:00Z')) {} now() { return new Date(this.current); } }
export class RecordingChannel implements NotificationChannel {
  readonly name = 'recording'; readonly sent: Array<{ to: User; subject: string; text: string }> = [];
  async send(to: User, subject: string, text: string) { this.sent.push({ to, subject, text }); }
}

export const CENTER = { lat: 53.9007, lon: 30.3314 };
export const NEAR = { lat: 53.91, lon: 30.35 };      // ≈ 1,6 км от центра
export const MID = { lat: 53.9807, lon: 30.4314 };   // ≈ 11 км от центра
export const photo = (mimetype = 'image/jpeg', size = 1000): UploadedFile => ({ originalname: 'pet.jpg', mimetype, size, buffer: Buffer.from('x') });
export const listingDto = (over: Record<string, unknown> = {}) => ({
  breedId: 2, colorId: 7, eventAt: '2026-11-30T08:00:00Z', lat: CENTER.lat, lon: CENTER.lon, specialMarks: 'красный ошейник шрам на ухе', ...over,
}) as any;

/** Сборка приложения «вручную»: те же классы и те же зависимости, что связывает DI-контейнер NestJS. */
export function buildApp(options: { components?: (c: AppConfig) => ScoreComponent[] } = {}) {
  const config = loadConfig({});
  const clock = new MutableClock();
  const db = new InMemoryDatabase().seedReference();
  const users = new Mem.InMemoryUserRepository(db), orgs = new Mem.InMemoryOrganizationRepository(db), listings = new Mem.InMemoryListingRepository(db);
  const photos = new Mem.InMemoryPhotoRepository(db), decisions = new Mem.InMemoryDecisionRepository(db), matches = new Mem.InMemoryMatchRepository(db);
  const payments = new Mem.InMemoryPaymentRepository(db), tariffs = new Mem.InMemoryTariffRepository(db), reference = new Mem.InMemoryReferenceRepository(db);
  const events = new InProcessEventBus(), storage = new MemoryPhotoStorage(), channel = new RecordingChannel();
  const tokens = new HmacTokenService(config, clock), gateway = new BePaidAdapter(config), hasher = new FakeHasher();
  const mapper = new ListingViewMapper(reference, photos, config);
  const components = options.components?.(config) ?? [new SpatialScore(config.scoring.w1), new TemporalScore(config.scoring.w2, config.scoring.alphaPerHour), new TextScore(config.scoring.w3)];
  const matching = new MatchingService(listings, matches, events, clock, config, new MatchScorer(components), mapper);
  const commands = new ListingCommandService(listings, listings, photos, storage, reference, events, clock, mapper);
  const queries = new ListingQueryService(listings, mapper);
  const moderation = new ModerationService(listings, listings, photos, decisions, events, clock, mapper);
  const orgVerification = new OrganizationVerificationService(orgs, users, clock);
  const paymentService = new PaymentService(listings, listings, payments, tariffs, gateway, events, clock);
  const b2b = new B2bService(orgs, listings, listings, matches, events, clock, mapper);
  const notifications = new NotificationService(users, [channel]);
  new DomainEventSubscriber(events, listings, matches, matching, notifications).onModuleInit();
  const auth = new AuthService(users, orgs, hasher, tokens, clock, config);
  const app = {
    config, clock, db, repos: { users, orgs, listings, photos, decisions, matches, payments }, events, tokens, gateway, channel, storage,
    services: { auth, matching, commands, queries, moderation, orgVerification, paymentService, b2b },
    controllers: {
      auth: new AuthController(auth), listings: new ListingsController(commands, queries), matching: new MatchingController(matching),
      moderation: new ModerationController(moderation, orgVerification), payments: new PaymentsController(paymentService), b2b: new B2bController(b2b),
    },
    guards: { jwt: new JwtAuthGuard(tokens), roles: (roles: string[] | undefined) => new RolesGuard({ getAllAndOverride: () => roles } as any) },
    /** Регистрирует пользователя и возвращает данные для вызова защищённых методов. */
    async user(email: string, role: 'user' | 'admin' = 'user'): Promise<AuthUser> {
      const now = clock.now();
      const u = await users.create({ email, passwordHash: await hasher.hash('pass12345'), lastName: 'Тест', firstName: 'Тест', phone: '+375291234567', role, status: 'active', organizationId: null, consentAt: now, createdAt: now });
      return { id: u.id, role: u.role, organizationId: null };
    },
    async verifiedStaff(email = 'staff@shelter.by'): Promise<AuthUser> {
      const now = clock.now();
      const org = await orgs.create({ name: 'Приют «Лапа помощи»', unp: '123456789', kind: 'shelter', address: 'Могилёв, ул. Ленинская, 14', point: CENTER, contactPhone: '+375291112233', verification: 'verified', verifiedBy: null, verifiedAt: now, createdAt: now });
      const u = await users.create({ email, passwordHash: 'x', lastName: 'Тест', firstName: 'Тест', phone: '+375291234567', role: 'b2b_staff', status: 'active', organizationId: org.id, consentAt: now, createdAt: now });
      return { id: u.id, role: 'b2b_staff', organizationId: org.id };
    },
    /** Создаёт объявление и проводит его через модерацию (статус active). */
    async publish(kind: 'lost' | 'found', author: AuthUser, admin: AuthUser, dto: Record<string, unknown> = {}) {
      const view = kind === 'lost' ? await commands.createLost(author, listingDto(dto), [photo()]) : await commands.createFound(author, listingDto(dto), [photo()]);
      await moderation.decide(admin, view.id, { verdict: 'approved' });
      return view;
    },
    sign: (body: unknown) => BePaidAdapter.sign(config.paymentSecret, body).toString('hex'),
    hmac: (s: string) => createHmac('sha256', s),
  };
  return app;
}
export const rejects = async (promise: Promise<unknown>, name: string, text?: RegExp) => {
  await assertRejects(promise, (e: any) => e.constructor.name === name && (!text || text.test(e.message)));
};
