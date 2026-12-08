import assert from 'node:assert/strict';
import { test } from 'node:test';
import { buildApp } from './helpers';

const ctx = (req: any) => ({ switchToHttp: () => ({ getRequest: () => req }), getHandler: () => null, getClass: () => null }) as any;

test('JwtAuthGuard: нет заголовка → 401', () => {
  assert.throws(() => buildApp().guards.jwt.canActivate(ctx({ headers: {} })), (e: any) => e.constructor.name === 'UnauthorizedException');
});
test('JwtAuthGuard: недействительный маркер → 401', () => {
  assert.throws(() => buildApp().guards.jwt.canActivate(ctx({ headers: { authorization: 'Bearer abc.def.ghi' } })), (e: any) => e.constructor.name === 'UnauthorizedException');
});
test('JwtAuthGuard: действительный маркер кладёт пользователя в запрос', () => {
  const app = buildApp(); const req: any = { headers: { authorization: `Bearer ${app.tokens.sign({ sub: 7, role: 'admin', orgId: null })}` } };
  assert.equal(app.guards.jwt.canActivate(ctx(req)), true); assert.deepEqual(req.user, { id: 7, role: 'admin', organizationId: null });
});
test('RolesGuard: чужая роль → 403, своя роль и отсутствие ограничений → доступ', () => {
  const app = buildApp();
  assert.throws(() => app.guards.roles(['admin']).canActivate(ctx({ user: { role: 'user' } })), (e: any) => e.constructor.name === 'ForbiddenException');
  assert.equal(app.guards.roles(['admin']).canActivate(ctx({ user: { role: 'admin' } })), true);
  assert.equal(app.guards.roles(undefined).canActivate(ctx({ user: { role: 'user' } })), true);
});
