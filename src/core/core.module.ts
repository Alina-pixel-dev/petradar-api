import { Global, Module, Provider } from '@nestjs/common';
import { Pool } from 'pg';
import { loadConfig } from '../common/config/app-config';
import * as T from '../common/tokens';
import { DemoDataSeeder } from '../infrastructure/in-memory/demo-data.seeder';
import { InMemoryDatabase } from '../infrastructure/in-memory/in-memory-database';
import * as Mem from '../infrastructure/in-memory/in-memory.repositories';
import { InProcessEventBus } from '../infrastructure/events/in-process-event-bus';
import { ConsoleEmailChannel, ConsolePushChannel } from '../infrastructure/notifications/console-channels';
import { BePaidAdapter } from '../infrastructure/payments/bepaid.adapter';
import * as Pg from '../infrastructure/postgres/pg-repositories';
import { BcryptPasswordHasher } from '../infrastructure/security/bcrypt-password-hasher';
import { HmacTokenService } from '../infrastructure/security/hmac-token.service';
import { SystemClock } from '../infrastructure/security/system-clock';
import { LocalFileStorage } from '../infrastructure/storage/local-file-storage';

const config = loadConfig();

/** Связывает абстракции (токены) с реализациями. Замена хранилища — изменение только этого модуля (DIP, OCP). */
const infrastructure: Provider[] = [
  { provide: T.APP_CONFIG, useValue: config },
  { provide: T.CLOCK, useClass: SystemClock },
  { provide: T.EVENT_BUS, useClass: InProcessEventBus },
  { provide: T.TOKEN_SERVICE, useClass: HmacTokenService },
  { provide: T.PASSWORD_HASHER, useClass: BcryptPasswordHasher },
  { provide: T.PAYMENT_GATEWAY, useClass: BePaidAdapter },
  { provide: T.PHOTO_STORAGE, useClass: LocalFileStorage },
  ConsoleEmailChannel, ConsolePushChannel,
  { provide: T.NOTIFICATION_CHANNELS, useFactory: (e: ConsoleEmailChannel, p: ConsolePushChannel) => [e, p], inject: [ConsoleEmailChannel, ConsolePushChannel] },
];

const memory: Provider[] = [
  { provide: InMemoryDatabase, useFactory: () => new InMemoryDatabase().seedReference() },
  Mem.InMemoryUserRepository, Mem.InMemoryOrganizationRepository, Mem.InMemoryListingRepository, Mem.InMemoryPhotoRepository, Mem.InMemoryDecisionRepository,
  Mem.InMemoryMatchRepository, Mem.InMemoryPaymentRepository, Mem.InMemoryTariffRepository, Mem.InMemoryReferenceRepository,
  { provide: T.USER_REPOSITORY, useExisting: Mem.InMemoryUserRepository },
  { provide: T.ORGANIZATION_REPOSITORY, useExisting: Mem.InMemoryOrganizationRepository },
  { provide: T.LISTING_READER, useExisting: Mem.InMemoryListingRepository },
  { provide: T.LISTING_WRITER, useExisting: Mem.InMemoryListingRepository },
  { provide: T.PHOTO_REPOSITORY, useExisting: Mem.InMemoryPhotoRepository },
  { provide: T.DECISION_REPOSITORY, useExisting: Mem.InMemoryDecisionRepository },
  { provide: T.MATCH_REPOSITORY, useExisting: Mem.InMemoryMatchRepository },
  { provide: T.PAYMENT_REPOSITORY, useExisting: Mem.InMemoryPaymentRepository },
  { provide: T.TARIFF_REPOSITORY, useExisting: Mem.InMemoryTariffRepository },
  { provide: T.REFERENCE_REPOSITORY, useExisting: Mem.InMemoryReferenceRepository },
  DemoDataSeeder,
];

const postgres: Provider[] = [
  { provide: T.PG_POOL, useFactory: () => new Pool({ connectionString: config.databaseUrl, options: '-c search_path=petradar,public' }) },
  Pg.PgUserRepository, Pg.PgOrganizationRepository, Pg.PgListingRepository, Pg.PgPhotoRepository, Pg.PgDecisionRepository,
  Pg.PgMatchRepository, Pg.PgPaymentRepository, Pg.PgTariffRepository, Pg.PgReferenceRepository,
  { provide: T.USER_REPOSITORY, useExisting: Pg.PgUserRepository },
  { provide: T.ORGANIZATION_REPOSITORY, useExisting: Pg.PgOrganizationRepository },
  { provide: T.LISTING_READER, useExisting: Pg.PgListingRepository },
  { provide: T.LISTING_WRITER, useExisting: Pg.PgListingRepository },
  { provide: T.PHOTO_REPOSITORY, useExisting: Pg.PgPhotoRepository },
  { provide: T.DECISION_REPOSITORY, useExisting: Pg.PgDecisionRepository },
  { provide: T.MATCH_REPOSITORY, useExisting: Pg.PgMatchRepository },
  { provide: T.PAYMENT_REPOSITORY, useExisting: Pg.PgPaymentRepository },
  { provide: T.TARIFF_REPOSITORY, useExisting: Pg.PgTariffRepository },
  { provide: T.REFERENCE_REPOSITORY, useExisting: Pg.PgReferenceRepository },
];

const providers = [...infrastructure, ...(config.storage === 'postgres' ? postgres : memory)];

@Global()
@Module({ providers, exports: [
  T.APP_CONFIG, T.CLOCK, T.EVENT_BUS, T.TOKEN_SERVICE, T.PASSWORD_HASHER, T.PAYMENT_GATEWAY, T.PHOTO_STORAGE, T.NOTIFICATION_CHANNELS,
  T.USER_REPOSITORY, T.ORGANIZATION_REPOSITORY, T.LISTING_READER, T.LISTING_WRITER, T.PHOTO_REPOSITORY, T.DECISION_REPOSITORY,
  T.MATCH_REPOSITORY, T.PAYMENT_REPOSITORY, T.TARIFF_REPOSITORY, T.REFERENCE_REPOSITORY,
] })
export class CoreModule {}
