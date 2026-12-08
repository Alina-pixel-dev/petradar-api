import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp, rejects } from './helpers';

const base = { accountType: 'user' as const, email: 'anna@mail.by', password: 'pass12345', lastName: 'Иванова', firstName: 'Анна', phone: '+375291112233', consent: true };

test('регистрация владельца: роль user, статус active', async () => {
  const r = await buildApp().controllers.auth.register(base);
  assert.equal(r.role, 'user'); assert.equal(r.status, 'active'); assert.equal(r.organizationId, null);
});
test('повторная регистрация с тем же email (без учёта регистра) → 409', async () => {
  const app = buildApp(); await app.controllers.auth.register(base);
  await rejects(app.controllers.auth.register({ ...base, email: 'ANNA@mail.by' }), 'ConflictException');
});
test('слабый пароль, телефон и отсутствие согласия → 400 со списком ошибок', async () => {
  await rejects(buildApp().controllers.auth.register({ ...base, password: 'short', phone: '123', consent: false }), 'BadRequestException', /password.*phone.*consent/s);
});
test('организация: обязательные поля УНП и координаты', async () => {
  await rejects(buildApp().controllers.auth.register({ ...base, accountType: 'b2b' }), 'BadRequestException', /orgName.*unp/s);
});
test('организация регистрируется со статусом pending и входит только после верификации', async () => {
  const app = buildApp(); const admin = await app.user('admin@x.by', 'admin');
  const reg = await app.controllers.auth.register({ ...base, accountType: 'b2b', orgName: 'Приют', unp: '123456789', orgKind: 'shelter', address: 'Могилёв', lat: 53.9, lon: 30.3 });
  assert.equal(reg.role, 'b2b_staff'); assert.equal(reg.status, 'pending');
  await rejects(app.controllers.auth.login({ email: base.email, password: base.password }), 'ForbiddenException', /верификац/);
  await app.controllers.moderation.decideOrganization(admin, reg.organizationId!, { decision: 'verified' });
  const token = await app.controllers.auth.login({ email: base.email, password: base.password });
  assert.equal(token.role, 'b2b_staff');
});
test('вход: корректный маркер Bearer, неверный пароль → 401', async () => {
  const app = buildApp(); await app.controllers.auth.register(base);
  const t = await app.controllers.auth.login({ email: base.email, password: base.password });
  assert.equal(t.tokenType, 'Bearer'); assert.equal(t.expiresIn, 3600);
  const payload = app.tokens.verify(t.accessToken); assert.equal(payload?.role, 'user');
  await rejects(app.controllers.auth.login({ email: base.email, password: 'wrong12345' }), 'UnauthorizedException');
  await rejects(app.controllers.auth.login({ email: 'none@mail.by', password: 'x' }), 'UnauthorizedException');
});
test('маркер: подделка подписи и истёкший срок отклоняются', async () => {
  const app = buildApp(); const token = app.tokens.sign({ sub: 1, role: 'user', orgId: null });
  assert.ok(app.tokens.verify(token));
  assert.equal(app.tokens.verify(token.slice(0, -2) + 'xx'), null);
  app.clock.current = new Date('2026-11-30T14:00:00Z'); assert.equal(app.tokens.verify(token), null);
});
