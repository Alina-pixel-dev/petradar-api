import { Module } from '@nestjs/common';
import { AppConfig } from './common/config/app-config';
import { APP_CONFIG, SCORE_COMPONENTS } from './common/tokens';
import { AuthController } from './auth/auth.controller';
import { AuthService } from './auth/auth.service';
import { B2bController } from './b2b/b2b.controller';
import { B2bService } from './b2b/b2b.service';
import { CoreModule } from './core/core.module';
import { ListingCommandService } from './listings/listing-command.service';
import { ListingQueryService } from './listings/listing-query.service';
import { ListingViewMapper } from './listings/listing-view.mapper';
import { ListingsController } from './listings/listings.controller';
import { MatchingController } from './matching/matching.controller';
import { MatchingService } from './matching/matching.service';
import { MatchScorer, SpatialScore, TemporalScore, TextScore } from './matching/score-components';
import { ModerationController } from './moderation/moderation.controller';
import { ModerationService } from './moderation/moderation.service';
import { OrganizationVerificationService } from './moderation/organization-verification.service';
import { DomainEventSubscriber } from './notifications/domain-event.subscriber';
import { NotificationService } from './notifications/notification.service';
import { PaymentService } from './payments/payment.service';
import { PaymentsController } from './payments/payments.controller';
import { ReferenceController } from './reference/reference.controller';

/** Корневой модуль: контроллеры принимают запросы, сервисы содержат бизнес-логику, зависимости внедряются через CoreModule. */
@Module({
  imports: [CoreModule],
  controllers: [AuthController, ListingsController, MatchingController, ModerationController, PaymentsController, B2bController, ReferenceController],
  providers: [
    AuthService, ListingCommandService, ListingQueryService, ListingViewMapper, MatchingService, MatchScorer,
    ModerationService, OrganizationVerificationService, PaymentService, B2bService, NotificationService, DomainEventSubscriber,
    {
      provide: SCORE_COMPONENTS,
      useFactory: (c: AppConfig) => [new SpatialScore(c.scoring.w1), new TemporalScore(c.scoring.w2, c.scoring.alphaPerHour), new TextScore(c.scoring.w3)],
      inject: [APP_CONFIG],
    },
  ],
})
export class AppModule {}
