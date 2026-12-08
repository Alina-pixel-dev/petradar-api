import assert from 'node:assert/strict';
import { test } from 'node:test';
import { TextScore } from '../src/matching/score-components';
import { buildApp, MID, rejects } from './helpers';

test('UC-5: близкая находка с похожими приметами даёт совпадение, расстояние по формуле гаверсинуса', async () => {
  const app = buildApp(); const owner = await app.user('o@x.by'); const admin = await app.user('a@x.by', 'admin');
  const lost = await app.publish('lost', owner, admin); await app.publish('found', owner, admin, { lat: 53.91, lon: 30.35, eventAt: '2026-11-30T11:00:00Z' });
  const [m] = (await app.services.matching.listForOwner(owner, lost.id)).items;
  assert.equal(m.distanceKm, 1.598); assert.ok(m.kMatch >= 0.65); assert.equal(m.status, 'notified');
  assert.ok(app.channel.sent.some((m) => /совпадение/.test(m.subject) && m.to.id === owner.id));
});
test('находка вне радиуса или другого вида совпадений не создаёт; повторный запуск не создаёт дубликатов', async () => {
  const app = buildApp(); const owner = await app.user('o@x.by'); const admin = await app.user('a@x.by', 'admin');
  const lost = await app.publish('lost', owner, admin);
  await app.publish('found', owner, admin, { lat: MID.lat, lon: MID.lon });             // ≈ 11 км > 5 км
  await app.publish('found', owner, admin, { lat: 53.91, lon: 30.35, breedId: 7 });     // кошка
  assert.equal((await app.services.matching.listForOwner(owner, lost.id)).total, 0);
  const near = await app.publish('found', owner, admin, { lat: 53.91, lon: 30.35 });
  assert.equal((await app.services.matching.runMatching(near.id)).length, 0);           // пара уже сохранена при публикации
  assert.equal((await app.services.matching.listForOwner(owner, lost.id)).total, 1);
});
test('порог Kmatch: совпадение с несхожим описанием отбрасывается', async () => {
  const app = buildApp(); const owner = await app.user('o@x.by'); const admin = await app.user('a@x.by', 'admin');
  const lost = await app.publish('lost', owner, admin);
  await app.publish('found', owner, admin, { lat: 53.93, lon: 30.38, specialMarks: 'белые носочки', eventAt: '2026-11-25T08:00:00Z' });
  assert.equal((await app.services.matching.listForOwner(owner, lost.id)).total, 0);
});
test('шаблон Strategy (OCP, LSP): состав оценки меняется подстановкой компонентов без правки MatchingService', async () => {
  const app = buildApp({ components: () => [new TextScore(1)] });                       // только текстовое сходство
  const owner = await app.user('o@x.by'); const admin = await app.user('a@x.by', 'admin');
  const lost = await app.publish('lost', owner, admin);
  await app.publish('found', owner, admin, { lat: 53.935, lon: 30.38 });               // ≈ 4,3 км, описание то же
  assert.equal((await app.services.matching.listForOwner(owner, lost.id)).items[0].kMatch, 1);
});
test('совпадения видны только автору объявления и администратору', async () => {
  const app = buildApp(); const owner = await app.user('o@x.by'); const other = await app.user('x@x.by'); const admin = await app.user('a@x.by', 'admin');
  const lost = await app.publish('lost', owner, admin);
  await rejects(app.controllers.matching.list(other, lost.id), 'ForbiddenException');
  assert.equal((await app.controllers.matching.list(admin, lost.id)).total, 0);
  await rejects(app.controllers.matching.list(owner, 999), 'NotFoundException');
});
