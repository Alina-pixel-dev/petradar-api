import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp, rejects } from './helpers';

test('UC-6: организация без верификации не имеет доступа', async () => {
  const app = buildApp(); await rejects(app.controllers.b2b.lookup({ id: 5, role: 'b2b_staff', organizationId: null }, '643094100123456'), 'ForbiddenException');
});
test('FR6-1: экспресс-проверка по номеру чипа и по виду животного в радиусе организации', async () => {
  const app = buildApp(); const staff = await app.verifiedStaff(); const owner = await app.user('o@x.by'); const admin = await app.user('a@x.by', 'admin');
  const lost = await app.publish('lost', owner, admin, { chipNumber: '643094100123456' });
  const byChip = await app.controllers.b2b.lookup(staff, '643094100123456');
  assert.equal(byChip.total, 1); assert.equal(byChip.items[0].id, lost.id); assert.equal(byChip.items[0].distanceKm, 0);
  assert.equal((await app.controllers.b2b.lookup(staff, '000000000000000')).total, 0);
  assert.equal((await app.controllers.b2b.lookup(staff, undefined, '1')).total, 1);
  assert.equal((await app.controllers.b2b.lookup(staff, undefined, '2')).total, 0);
  await rejects(app.controllers.b2b.lookup(staff), 'BadRequestException');
});
test('FR6-2: подтверждение нахождения закрывает пропажу, подтверждает совпадения и уведомляет владельца контактами организации', async () => {
  const app = buildApp(); const staff = await app.verifiedStaff(); const owner = await app.user('o@x.by'); const admin = await app.user('a@x.by', 'admin');
  const lost = await app.publish('lost', owner, admin); await app.publish('found', staff, admin, { lat: 53.91, lon: 30.35 });
  const r = await app.controllers.b2b.confirm(staff, lost.id);
  assert.equal(r.status, 'pet_found'); assert.equal(r.organization.contactPhone, '+375291112233');
  assert.equal(app.repos.matches['rows'][0].status, 'confirmed');
  const last = app.channel.sent.at(-1)!; assert.equal(last.to.id, owner.id); assert.match(last.text, /Лапа помощи.*\+375291112233/);
  await rejects(app.controllers.b2b.confirm(staff, lost.id), 'ConflictException');
  await rejects(app.controllers.b2b.confirm(staff, 999), 'NotFoundException');
});
