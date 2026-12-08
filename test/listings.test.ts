import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp, CENTER, listingDto, MID, photo, rejects } from './helpers';

test('UC-1: объявление о пропаже сохраняется в статусе pending_moderation, радиус 20 км ограничивается до 5 (BR-2)', async () => {
  const app = buildApp(); const owner = await app.user('o@x.by');
  const v = await app.controllers.listings.createLost(owner, listingDto({ radiusKm: 20 }), [photo(), photo('image/png')]);
  assert.equal(v.status, 'pending_moderation'); assert.equal(v.radiusKm, 5); assert.equal(v.isTurbo, false);
  assert.equal(v.photos.length, 2); assert.equal(v.photos[0].isMain, true); assert.equal(v.species, 'Собака'); assert.equal(v.chipNumber, null);
});
test('UC-1: без фотографии, неверный формат, большой файл, будущая дата, неверные координаты → 400', async () => {
  const app = buildApp(); const owner = await app.user('o@x.by'); const c = app.controllers.listings;
  await rejects(c.createLost(owner, listingDto(), []), 'BadRequestException', /фотографию/);
  await rejects(c.createLost(owner, listingDto(), [photo('image/gif')]), 'BadRequestException', /JPEG и PNG/);
  await rejects(c.createLost(owner, listingDto(), [photo('image/png', 11 * 1024 * 1024)]), 'BadRequestException', /10 Мб/);
  await rejects(c.createLost(owner, listingDto({ eventAt: '2027-01-01T00:00:00Z' }), [photo()]), 'BadRequestException', /будущем/);
  await rejects(c.createLost(owner, listingDto({ lat: 95 }), [photo()]), 'BadRequestException', /координаты/);
  await rejects(c.createLost(owner, listingDto({ chipNumber: '123' }), [photo()]), 'BadRequestException', /15 цифр/);
  await rejects(c.createLost(owner, listingDto({ breedId: 99 }), [photo()]), 'BadRequestException', /порода/);
});
test('UC-4: объявление о находке имеет радиус 5 км независимо от запроса', async () => {
  const app = buildApp(); const v = await app.controllers.listings.createFound(await app.user('f@x.by'), listingDto({ radiusKm: 20 }), [photo()]);
  assert.equal(v.kind, 'found'); assert.equal(v.radiusKm, 5);
});
test('UC-3: карта показывает только активные объявления; фильтры по типу, виду и радиусу', async () => {
  const app = buildApp(); const admin = await app.user('a@x.by', 'admin'); const owner = await app.user('o@x.by');
  await app.controllers.listings.createLost(owner, listingDto(), [photo()]);                         // ожидает модерации
  const lost = await app.publish('lost', owner, admin); const found = await app.publish('found', owner, admin, { lat: MID.lat, lon: MID.lon, breedId: 7 });
  const all = await app.controllers.listings.search({});
  assert.equal(all.total, 2);
  assert.deepEqual((await app.controllers.listings.search({ kind: 'found' })).items.map((i) => i.id), [found.id]);
  assert.deepEqual((await app.controllers.listings.search({ speciesId: 2 })).items.map((i) => i.id), [found.id]);
  assert.deepEqual((await app.controllers.listings.search({ lat: CENTER.lat, lon: CENTER.lon, radiusKm: 5 })).items.map((i) => i.id), [lost.id]);
  assert.equal((await app.controllers.listings.search({ lat: CENTER.lat, lon: CENTER.lon, radiusKm: 20 })).total, 2);
});
test('публичная карточка скрывает неопубликованные объявления и номер чипа', async () => {
  const app = buildApp(); const admin = await app.user('a@x.by', 'admin'); const owner = await app.user('o@x.by');
  const draft = await app.controllers.listings.createLost(owner, listingDto({ chipNumber: '643094100123456' }), [photo()]);
  await rejects(app.controllers.listings.getOne(draft.id), 'NotFoundException');
  await app.services.moderation.decide(admin, draft.id, { verdict: 'approved' });
  const open = await app.controllers.listings.getOne(draft.id);
  assert.equal(open.hasChip, true); assert.equal('chipNumber' in open, false);
  assert.equal((await app.controllers.listings.listMine(owner)).items[0].chipNumber, '643094100123456');
});
test('BR-7: закрыть объявление может только автор и только опубликованное', async () => {
  const app = buildApp(); const admin = await app.user('a@x.by', 'admin'); const owner = await app.user('o@x.by'); const other = await app.user('x@x.by');
  const draft = await app.controllers.listings.createLost(owner, listingDto(), [photo()]);
  await rejects(app.controllers.listings.close(owner, draft.id), 'ConflictException');
  await app.services.moderation.decide(admin, draft.id, { verdict: 'approved' });
  await rejects(app.controllers.listings.close(other, draft.id), 'ForbiddenException');
  await rejects(app.controllers.listings.close(owner, 999), 'NotFoundException');
  assert.equal((await app.controllers.listings.close(owner, draft.id)).status, 'closed');
});
