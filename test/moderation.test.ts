import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp, listingDto, photo, rejects } from './helpers';

test('UC-7: очередь содержит объявления на модерации в порядке поступления', async () => {
  const app = buildApp(); const owner = await app.user('o@x.by'); const admin = await app.user('a@x.by', 'admin');
  const a = await app.controllers.listings.createLost(owner, listingDto(), [photo()]); const b = await app.controllers.listings.createFound(owner, listingDto(), [photo()]);
  assert.deepEqual((await app.controllers.moderation.queue()).items.map((i) => i.id), [a.id, b.id]);
  await app.controllers.moderation.decide(admin, a.id, { verdict: 'approved' });
  assert.equal((await app.controllers.moderation.queue()).total, 1);
});
test('FR7-3: отклонение без причины невозможно, с причиной — автор получает уведомление', async () => {
  const app = buildApp(); const owner = await app.user('o@x.by'); const admin = await app.user('a@x.by', 'admin');
  const v = await app.controllers.listings.createLost(owner, listingDto(), [photo()]);
  await rejects(app.controllers.moderation.decide(admin, v.id, { verdict: 'rejected', reason: '   ' }), 'BadRequestException', /причину/);
  const r = await app.controllers.moderation.decide(admin, v.id, { verdict: 'rejected', reason: 'Нечёткое фото' });
  assert.equal(r.status, 'rejected'); assert.equal(app.repos.decisions['rows'].length, 1);
  assert.match(app.channel.sent.at(-1)!.text, /Нечёткое фото/); assert.equal(app.channel.sent.at(-1)!.to.id, owner.id);
});
test('FR7-2: одобрение публикует объявление и запускает поиск совпадений', async () => {
  const app = buildApp(); const owner = await app.user('o@x.by'); const admin = await app.user('a@x.by', 'admin');
  const lost = await app.publish('lost', owner, admin); await app.publish('found', owner, admin, { lat: 53.91, lon: 30.35 });
  const matches = await app.services.matching.listForOwner(owner, lost.id);
  assert.equal(matches.total, 1); assert.ok(matches.items[0].kMatch >= 0.65);
});
test('повторное решение по обработанному объявлению и неизвестное объявление', async () => {
  const app = buildApp(); const owner = await app.user('o@x.by'); const admin = await app.user('a@x.by', 'admin');
  const v = await app.controllers.listings.createLost(owner, listingDto(), [photo()]);
  await app.controllers.moderation.decide(admin, v.id, { verdict: 'approved' });
  await rejects(app.controllers.moderation.decide(admin, v.id, { verdict: 'approved' }), 'ConflictException');
  await rejects(app.controllers.moderation.decide(admin, 999, { verdict: 'approved' }), 'NotFoundException');
  await rejects(app.controllers.moderation.decide(admin, v.id, { verdict: 'maybe' as any }), 'BadRequestException');
});
test('верификация организаций: список ожидающих и отказ', async () => {
  const app = buildApp(); const admin = await app.user('a@x.by', 'admin');
  const reg = await app.controllers.auth.register({ accountType: 'b2b', email: 'o@org.by', password: 'pass12345', lastName: 'А', firstName: 'Б', phone: '+375291112233', consent: true, orgName: 'Клиника', unp: '987654321', orgKind: 'clinic', address: 'Минск', lat: 53.9, lon: 27.5 });
  assert.equal((await app.controllers.moderation.pendingOrganizations()).total, 1);
  assert.equal((await app.controllers.moderation.decideOrganization(admin, reg.organizationId!, { decision: 'rejected' })).verification, 'rejected');
  await rejects(app.controllers.moderation.decideOrganization(admin, reg.organizationId!, { decision: 'verified' }), 'ConflictException');
  await rejects(app.controllers.auth.login({ email: 'o@org.by', password: 'pass12345' }), 'ForbiddenException');
});
