/** Прогоняет полный сценарий через контроллеры и сохраняет реальные примеры запросов и ответов в docs/api-examples.json. */
import { writeFileSync } from 'node:fs';
import { buildApp, listingDto, photo } from '../test/helpers';

const ex: Record<string, { request?: unknown; response: unknown }> = {};
const asUser = (app: ReturnType<typeof buildApp>, token: string) => { const p = app.tokens.verify(token)!; return { id: p.sub, role: p.role as any, organizationId: p.orgId }; };

(async () => {
  const app = buildApp(); const c = app.controllers;
  const admin = await app.user('admin@petradar.by', 'admin');

  const regOwner = { accountType: 'user', email: 'anna@mail.by', password: 'pass12345', lastName: 'Иванова', firstName: 'Анна', phone: '+375291112233', consent: true } as const;
  ex.registerUser = { request: regOwner, response: await c.auth.register(regOwner as any) };
  const loginReq = { email: 'anna@mail.by', password: 'pass12345' };
  const login = await c.auth.login(loginReq); ex.login = { request: loginReq, response: { ...login, accessToken: login.accessToken.slice(0, 24) + '…' } };
  const owner = asUser(app, login.accessToken);

  const regOrg = { accountType: 'b2b', email: 'lapa@shelter.by', password: 'b2b12345', lastName: 'Петров', firstName: 'Пётр', phone: '+375291234567', consent: true, orgName: 'Приют «Лапа помощи»', unp: '123456789', orgKind: 'shelter', address: 'Могилёв, ул. Ленинская, 14', lat: 53.9007, lon: 30.3314, orgPhone: '+375291112233' } as const;
  const org = await c.auth.register(regOrg as any); ex.registerOrg = { request: regOrg, response: org };
  ex.pendingOrgs = { response: await c.moderation.pendingOrganizations() };
  const orgDecision = { decision: 'verified' } as const; ex.verifyOrg = { request: orgDecision, response: await c.moderation.decideOrganization(admin, org.organizationId!, orgDecision) };
  const staff = asUser(app, (await c.auth.login({ email: 'lapa@shelter.by', password: 'b2b12345' })).accessToken);

  ex.reference = { response: await app['repos'].listings && { species: app.db.species, breeds: app.db.breeds.slice(0, 3), colors: app.db.colors.slice(0, 3), '...': 'сокращено' } };

  const lostForm = { breedId: 2, colorId: 7, eventAt: '2026-11-30T08:00:00Z', lat: 53.9007, lon: 30.3314, sex: 'male', petName: 'Рекс', specialMarks: 'красный ошейник, шрам на ухе', chipNumber: '643094100123456', addressText: 'Могилёв, ул. Первомайская', radiusKm: 20 };
  const lost = await c.listings.createLost(owner, listingDto(lostForm), [photo()]);
  ex.createLost = { request: { ...lostForm, photos: '[файл JPEG/PNG, до 5 шт.]' }, response: lost };
  ex.listMine = { response: await c.listings.listMine(owner) };
  ex.queue = { response: await c.moderation.queue() };
  const approve = { verdict: 'approved' } as const; ex.approve = { request: approve, response: await c.moderation.decide(admin, lost.id, approve) };

  const foundForm = { breedId: 2, colorId: 7, eventAt: '2026-11-30T11:00:00Z', lat: 53.91, lon: 30.35, specialMarks: 'красный ошейник, шрам', addressText: 'Могилёв, пр-т Мира, 3' };
  const found = await c.listings.createFound(staff, listingDto(foundForm), [photo('image/png')]);
  ex.createFound = { request: { ...foundForm, photos: '[файл JPEG/PNG, до 5 шт.]' }, response: found };
  const rej = { verdict: 'rejected', reason: 'Нечёткое фото, повторите загрузку' } as const;
  const spare = await c.listings.createFound(owner, listingDto({ ...foundForm, specialMarks: 'белый пёс' }), [photo()]);
  ex.reject = { request: rej, response: await c.moderation.decide(admin, spare.id, rej) };
  await c.moderation.decide(admin, found.id, approve);

  ex.search = { response: await c.listings.search({ kind: 'found', lat: 53.9007, lon: 30.3314, radiusKm: 5 }) };
  ex.getOne = { response: await c.listings.getOne(lost.id) };
  ex.matches = { response: await c.matching.list(owner, lost.id) };
  ex.lookup = { response: await c.b2b.lookup(staff, '643094100123456') };

  const turbo = await c.payments.startTurbo(owner, lost.id); ex.turbo = { response: turbo };
  const cb = { transactionId: turbo.transactionId, status: 'successful', amount: 10 } as const;
  ex.callback = { request: { headers: { 'X-Signature': app.sign(cb).slice(0, 16) + '…' }, body: cb }, response: await c.payments.callback(cb as any, app.sign(cb)) };

  ex.confirm = { response: await c.b2b.confirm(staff, lost.id) };
  const second = await c.listings.createLost(owner, listingDto(), [photo()]); await c.moderation.decide(admin, second.id, approve);
  ex.close = { response: await c.listings.close(owner, second.id) };
  writeFileSync('docs/api-examples.json', JSON.stringify(ex, null, 2));
  console.log('записано примеров:', Object.keys(ex).length);
})();
