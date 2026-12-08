import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp, MID, rejects } from './helpers';

async function scenario() {
  const app = buildApp(); const owner = await app.user('o@x.by'); const admin = await app.user('a@x.by', 'admin');
  const lost = await app.publish('lost', owner, admin);
  return { app, owner, admin, lost };
}
const callback = (app: ReturnType<typeof buildApp>, tx: string, status: any, amount: number) => {
  const body = { transactionId: tx, status, amount };
  return app.controllers.payments.callback(body, app.sign(body));
};

test('UC-2: создание платежа — стоимость 10 BYN, ссылка на страницу шлюза с идентификатором транзакции', async () => {
  const { app, owner, lost } = await scenario();
  const p = await app.controllers.payments.startTurbo(owner, lost.id);
  assert.equal(p.amount, 10); assert.equal(p.currency, 'BYN'); assert.match(p.paymentUrl, new RegExp(`order=${p.transactionId}`)); assert.match(p.paymentUrl, /amount=10\.00/);
});
test('Турбо-поиск может подключить только автор опубликованного объявления', async () => {
  const { app, owner, lost } = await scenario(); const other = await app.user('x@x.by');
  await rejects(app.controllers.payments.startTurbo(other, lost.id), 'ForbiddenException');
  await rejects(app.controllers.payments.startTurbo(owner, 999), 'NotFoundException');
  const closed = await app.controllers.listings.close(owner, lost.id);
  await rejects(app.controllers.payments.startTurbo(owner, closed.id), 'ConflictException');
});
test('SI-2: ответ шлюза с неверной или отсутствующей подписью отклоняется (401)', async () => {
  const { app, owner, lost } = await scenario(); const p = await app.controllers.payments.startTurbo(owner, lost.id);
  const body = { transactionId: p.transactionId, status: 'successful' as const, amount: 10 };
  await rejects(app.controllers.payments.callback(body, 'ab'.repeat(32)), 'UnauthorizedException');
  await rejects(app.controllers.payments.callback(body, undefined as any), 'UnauthorizedException');
});
test('FR2-3: после успешной оплаты радиус 20 км, повторный поиск находит совпадение в 11 км', async () => {
  const { app, owner, admin, lost } = await scenario();
  await app.publish('found', owner, admin, { lat: MID.lat, lon: MID.lon, eventAt: '2026-11-30T09:00:00Z' });
  assert.equal((await app.services.matching.listForOwner(owner, lost.id)).total, 0);
  const p = await app.controllers.payments.startTurbo(owner, lost.id);
  assert.deepEqual(await callback(app, p.transactionId, 'successful', 10), { transactionId: p.transactionId, status: 'paid' });
  const mine = (await app.controllers.listings.listMine(owner)).items[0];
  assert.equal(mine.radiusKm, 20); assert.equal(mine.isTurbo, true);
  assert.equal((await app.services.matching.listForOwner(owner, lost.id)).total, 1);
  assert.ok(app.channel.sent.some((m) => /Турбо-поиск активирован/.test(m.subject)));
});
test('повторный ответ шлюза безопасен; повторное подключение — 409', async () => {
  const { app, owner, lost } = await scenario(); const p = await app.controllers.payments.startTurbo(owner, lost.id);
  await callback(app, p.transactionId, 'successful', 10);
  const sentBefore = app.channel.sent.length;
  assert.equal((await callback(app, p.transactionId, 'failed', 10)).status, 'paid'); assert.equal(app.channel.sent.length, sentBefore);
  await rejects(app.controllers.payments.startTurbo(owner, lost.id), 'ConflictException');
});
test('несовпадение суммы, отказ и отмена не расширяют радиус; неизвестная транзакция — 404', async () => {
  const { app, owner, lost } = await scenario();
  const a = await app.controllers.payments.startTurbo(owner, lost.id);
  assert.equal((await callback(app, a.transactionId, 'successful', 5)).status, 'failed');
  const b = await app.controllers.payments.startTurbo(owner, lost.id);
  assert.equal((await callback(app, b.transactionId, 'cancelled', 10)).status, 'cancelled');
  assert.equal((await app.controllers.listings.listMine(owner)).items[0].radiusKm, 5);
  await rejects(callback(app, 'pr-unknown', 'successful', 10), 'NotFoundException');
});
