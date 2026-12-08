import { Inject, Injectable } from '@nestjs/common';
import { createHmac, timingSafeEqual } from 'crypto';
import { AppConfig } from '../../common/config/app-config';
import { APP_CONFIG } from '../../common/tokens';
import { Payment } from '../../domain/models';
import { PaymentGateway } from '../../domain/ports';

/**
 * Шаблон Adapter: приводит платёжный шлюз к внутреннему интерфейсу PaymentGateway.
 * Формирует ссылку на защищённую страницу оплаты и проверяет контрольную подпись SHA-256 ответа шлюза (SI-2).
 * Параметры реального шлюза (bePaid) задаются конфигурацией; данные карты в системе не обрабатываются.
 */
@Injectable()
export class BePaidAdapter implements PaymentGateway {
  constructor(@Inject(APP_CONFIG) private readonly config: AppConfig) {}

  createInvoice(payment: Payment): string {
    const query = new URLSearchParams({ order: payment.transactionId, amount: payment.amount.toFixed(2), currency: payment.currency });
    return `${this.config.paymentBaseUrl}?${query.toString()}`;
  }

  verify(body: unknown, signature: string): boolean {
    const expected = BePaidAdapter.sign(this.config.paymentSecret, body);
    const given = Buffer.from(signature, 'hex');
    return given.length === expected.length && timingSafeEqual(given, expected);
  }

  static sign(secret: string, body: unknown): Buffer {
    return createHmac('sha256', secret).update(JSON.stringify(body)).digest();
  }
}
