import { ConflictException, ForbiddenException, Inject, Injectable, NotFoundException, UnauthorizedException } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { CLOCK, EVENT_BUS, LISTING_READER, LISTING_WRITER, PAYMENT_GATEWAY, PAYMENT_REPOSITORY, TARIFF_REPOSITORY } from '../common/tokens';
import { AuthUser, PaymentStatus } from '../domain/models';
import { Clock, EventBus, ListingReader, ListingWriter, PaymentGateway, PaymentRepository, TariffRepository } from '../domain/ports';
import { GatewayCallbackDto } from './dto';

/** UC-2: активация Турбо-поиска (BR-2, FR2-1…FR2-3). Шлюз подключается через интерфейс PaymentGateway (шаблон Adapter). */
@Injectable()
export class PaymentService {
  constructor(
    @Inject(LISTING_READER) private readonly reader: ListingReader,
    @Inject(LISTING_WRITER) private readonly writer: ListingWriter,
    @Inject(PAYMENT_REPOSITORY) private readonly payments: PaymentRepository,
    @Inject(TARIFF_REPOSITORY) private readonly tariffs: TariffRepository,
    @Inject(PAYMENT_GATEWAY) private readonly gateway: PaymentGateway,
    @Inject(EVENT_BUS) private readonly events: EventBus,
    @Inject(CLOCK) private readonly clock: Clock,
  ) {}

  async startTurbo(user: AuthUser, listingId: number) {
    const listing = await this.reader.findById(listingId);
    if (!listing) throw new NotFoundException('Объявление не найдено');
    if (listing.authorId !== user.id) throw new ForbiddenException('Подключить Турбо-поиск может только автор объявления');
    if (!['pending_moderation', 'active'].includes(listing.status)) throw new ConflictException('Турбо-поиск недоступен для этого объявления');
    const tariff = await this.tariffs.findByCode('TURBO');
    if (!tariff) throw new NotFoundException('Тариф не найден');
    if (listing.radiusKm >= tariff.radiusKm) throw new ConflictException('Турбо-поиск уже активирован');
    const payment = await this.payments.create({
      listingId, tariffId: tariff.id, transactionId: `pr-${randomUUID()}`, amount: tariff.price, currency: tariff.currency,
      status: 'created', createdAt: this.clock.now(), paidAt: null,
    });
    return { paymentId: payment.id, transactionId: payment.transactionId, amount: payment.amount, currency: payment.currency, paymentUrl: this.gateway.createInvoice(payment) };
  }

  /** Ответ шлюза. Подпись считается по каноническому JSON {transactionId, status, amount} (SI-2). Повторный ответ безопасен. */
  async handleCallback(body: GatewayCallbackDto, signatureHex: string) {
    const canonical = { transactionId: body.transactionId, status: body.status, amount: body.amount };
    if (!signatureHex || !this.gateway.verify(canonical, signatureHex)) throw new UnauthorizedException('Контрольная подпись не прошла проверку');
    const payment = await this.payments.findByTransaction(body.transactionId);
    if (!payment) throw new NotFoundException('Транзакция не найдена');
    if (payment.status !== 'created') return { transactionId: payment.transactionId, status: payment.status };

    const status: PaymentStatus = body.status === 'successful' && Number(body.amount) === payment.amount ? 'paid'
      : body.status === 'cancelled' ? 'cancelled' : 'failed';
    const now = this.clock.now();
    await this.payments.save({ ...payment, status, paidAt: status === 'paid' ? now : null });
    if (status === 'paid') {
      const tariff = await this.tariffs.findById(payment.tariffId);
      const listing = await this.reader.findById(payment.listingId);
      if (tariff && listing) await this.writer.save({ ...listing, radiusKm: tariff.radiusKm, updatedAt: now });     // FR2-3: R = 20 км
      await this.events.emit('payment.paid', { listingId: payment.listingId });
    }
    return { transactionId: payment.transactionId, status };
  }
}
