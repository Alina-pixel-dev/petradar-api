import { createHmac } from 'crypto';

const BASE = process.env.API_BASE ?? 'http://localhost:3000';
const results: Array<{ id: string; name: string; ok: boolean; detail: string }> = [];

function check(id: string, name: string, ok: boolean, detail: string) {
  results.push({ id, name, ok, detail });
}

async function call(path: string, init: RequestInit = {}) {
  const r = await fetch(BASE + path, init);
  const text = await r.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { body = text; }
  return { status: r.status, body };
}

const json = (method: string, body: unknown, token?: string): RequestInit => ({
  method,
  headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
  body: JSON.stringify(body),
});

const auth = (token: string) => ({ authorization: `Bearer ${token}` });
const sign = (body: unknown) => createHmac('sha256', 'dev-payment-secret').update(JSON.stringify(body)).digest('hex');

function listingForm(fields: Record<string, string>, withPhoto = true): FormData {
  const fd = new FormData();
  for (const [k, v] of Object.entries(fields)) fd.append(k, v);
  if (withPhoto) fd.append('photos', new Blob([Buffer.from('x')], { type: 'image/jpeg' }), 'pet.jpg');
  return fd;
}

const listingFields = (over: Record<string, string> = {}) => ({
  breedId: '2', colorId: '7', eventAt: '2026-12-08T08:00:00Z', lat: '53.9007', lon: '30.3314',
  sex: 'male', petName: 'Рекс', specialMarks: 'красный ошейник, шрам на ухе', chipNumber: '643094100123456',
  addressText: 'Могилёв, ул. Первомайская', radiusKm: '20', ...over,
});

async function login(email: string, password: string) {
  const r = await call('/api/v1/auth/login', json('POST', { email, password }));
  if (r.status !== 200) throw new Error(`login ${email}: ${r.status} ${JSON.stringify(r.body)}`);
  return r.body.accessToken as string;
}

async function main() {
  const admin = await login('admin@petradar.by', 'admin12345');
  const owner = await login('owner@petradar.by', 'user12345');
  const staff = await login('lapa@shelter.by', 'b2b12345');

  // TC-01 Регистрация
  const email = `test${Date.now()}@mail.by`;
  const reg = await call('/api/v1/auth/register', json('POST', {
    accountType: 'user', email, password: 'pass12345', lastName: 'Тестова', firstName: 'Алина',
    phone: '+375291112233', consent: true,
  }));
  check('TC-01', 'Регистрация владельца', reg.status === 201 && reg.body.role === 'user' && reg.body.status === 'active', `${reg.status} ${JSON.stringify(reg.body)}`);

  // TC-02 Вход и JWT
  check('TC-02', 'Вход в систему и выдача JWT', typeof owner === 'string' && owner.split('.').length === 3, 'маркер получен');

  // TC-03 UC-1 подача пропажи
  const lost = await call('/api/v1/listings/lost', { method: 'POST', headers: auth(owner), body: listingForm(listingFields()) });
  check('TC-03', 'UC-1 Подача объявления о пропаже', lost.status === 201 && lost.body.status === 'pending_moderation' && lost.body.radiusKm === 5, `${lost.status} id=${lost.body?.id} radius=${lost.body?.radiusKm}`);

  // TC-04 UC-1 валидация без фото
  const invalid = await call('/api/v1/listings/lost', { method: 'POST', headers: auth(owner), body: listingForm(listingFields(), false) });
  check('TC-04', 'UC-1 Валидация: обязательные поля и фотография', invalid.status === 400, `${invalid.status} ${JSON.stringify(invalid.body?.message ?? invalid.body)}`);

  // TC-05 UC-1 ограничение радиуса
  check('TC-05', 'UC-1 Ограничение радиуса 5 км', lost.status === 201 && lost.body.radiusKm === 5 && lost.body.isTurbo === false, `radiusKm=${lost.body?.radiusKm}`);

  // TC-06 UC-4 находка
  const foundFields: Record<string, string> = listingFields({ lat: '53.9100', lon: '30.3500', eventAt: '2026-12-08T11:00:00Z', petName: '', sex: 'unknown' });
  delete foundFields.chipNumber;
  const found = await call('/api/v1/listings/found', {
    method: 'POST', headers: auth(owner), body: listingForm(foundFields),
  });
  check('TC-06', 'UC-4 Регистрация находки', found.status === 201 && found.body.kind === 'found' && found.body.radiusKm === 5, `${found.status} id=${found.body?.id}`);

  // TC-07 UC-7 очередь модерации
  const queue = await call('/api/v1/moderation/queue', { headers: auth(admin) });
  check('TC-07', 'UC-7 Очередь модерации', queue.status === 200 && queue.body.total >= 2, `total=${queue.body?.total}`);

  // TC-08 UC-7 одобрение и запуск матчинга
  const approveLost = await call(`/api/v1/moderation/listings/${lost.body.id}/decision`, json('POST', { verdict: 'approved' }, admin));
  const approveFound = await call(`/api/v1/moderation/listings/${found.body.id}/decision`, json('POST', { verdict: 'approved' }, admin));
  check('TC-08', 'UC-7 Одобрение объявлений', approveLost.status === 201 && approveLost.body.status === 'active' && approveFound.status === 201 && approveFound.body.status === 'active', `${approveLost.status}/${approveFound.status}`);

  // TC-09 UC-3 карта и фильтры
  const map = await call('/api/v1/listings?kind=found&lat=53.9007&lon=30.3314&radiusKm=5', { headers: auth(owner) });
  check('TC-09', 'UC-3 Карта объявлений с фильтрами', map.status === 200 && Array.isArray(map.body.items), `total=${map.body?.total}`);

  // TC-10 UC-5 матчинг и уведомление
  const matches = await call(`/api/v1/listings/${lost.body.id}/matches`, { headers: auth(owner) });
  check('TC-10', 'UC-5 Геоанализ и совпадения', matches.status === 200 && matches.body.total >= 1 && matches.body.items[0].kMatch >= 0.65, `total=${matches.body?.total} kMatch=${matches.body?.items?.[0]?.kMatch}`);

  // TC-11 UC-2 создание платежа
  const turbo = await call(`/api/v1/listings/${lost.body.id}/turbo`, { method: 'POST', headers: auth(owner) });
  check('TC-11', 'UC-2 Создание платежа Турбо-поиск', turbo.status === 201 && turbo.body.amount === 10 && typeof turbo.body.paymentUrl === 'string', `${turbo.status} tx=${turbo.body?.transactionId}`);

  // TC-12 UC-2 неверная подпись
  const badCallback = await call('/api/v1/payments/callback', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': 'ab'.repeat(32) },
    body: JSON.stringify({ transactionId: turbo.body.transactionId, status: 'successful', amount: 10 }),
  });
  check('TC-12', 'UC-2 Проверка подписи платёжного шлюза', badCallback.status === 401, `${badCallback.status}`);

  // TC-13 UC-2 успешная оплата и радиус 20
  const callbackBody = { transactionId: turbo.body.transactionId, status: 'successful', amount: 10 };
  const paid = await call('/api/v1/payments/callback', {
    method: 'POST', headers: { 'content-type': 'application/json', 'x-signature': sign(callbackBody) },
    body: JSON.stringify(callbackBody),
  });
  const mine = await call('/api/v1/listings/mine', { headers: auth(owner) });
  const paidListing = (mine.body.items as any[]).find((x) => x.id === lost.body.id);
  check('TC-13', 'UC-2 Успешная оплата и радиус 20 км', paid.status === 200 && paid.body.status === 'paid' && paidListing?.radiusKm === 20, `${paid.status} radius=${paidListing?.radiusKm}`);

  // TC-14 UC-6 B2B экспресс-проверка
  const lookup = await call('/api/v1/b2b/lookup?chip=643094100123456', { headers: auth(staff) });
  check('TC-14', 'UC-6 Экспресс-проверка по чипу', lookup.status === 200 && lookup.body.total >= 1, `total=${lookup.body?.total}`);

  // TC-15 UC-6 подтверждение нахождения
  const confirm = await call(`/api/v1/b2b/listings/${lost.body.id}/confirm`, { method: 'POST', headers: auth(staff) });
  check('TC-15', 'UC-6 Подтверждение нахождения питомца', confirm.status === 201 && confirm.body.status === 'pet_found', `${confirm.status} status=${confirm.body?.status}`);

  // TC-16 BR-7 закрытие объявления
  const close = await call(`/api/v1/listings/${lost.body.id}/close`, { method: 'POST', headers: auth(owner) });
  check('TC-16', 'BR-7 Закрытие объявления автором', close.status === 201 && close.body.status === 'closed', `${close.status} status=${close.body?.status}`);

  // TC-17 RBAC: чужая роль
  const denied = await call('/api/v1/b2b/lookup?chip=643094100123456', { headers: auth(owner) });
  check('TC-17', 'RBAC: запрет доступа к B2B-методу', denied.status === 403, `${denied.status}`);

  // TC-18 недействительный маркер
  const unauthorized = await call('/api/v1/listings/mine', { headers: { authorization: 'Bearer invalid' } });
  check('TC-18', 'Защита API: недействительный маркер', unauthorized.status === 401, `${unauthorized.status}`);

  // TC-19 повторная регистрация
  const duplicate = await call('/api/v1/auth/register', json('POST', {
    accountType: 'user', email: email.toUpperCase(), password: 'pass12345', lastName: 'Тестова', firstName: 'Алина',
    phone: '+375291112233', consent: true,
  }));
  check('TC-19', 'Регистрация: уникальность email', duplicate.status === 409, `${duplicate.status}`);

  const passed = results.filter((r) => r.ok).length;
  console.log(JSON.stringify({ total: results.length, passed, failed: results.length - passed, results }, null, 2));
  if (passed !== results.length) process.exitCode = 1;
}

main().catch((e) => { console.error(e); process.exit(1); });
