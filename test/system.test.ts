import assert from 'node:assert/strict';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadConfig } from '../src/common/config/app-config';
import { InMemoryDatabase } from '../src/infrastructure/in-memory/in-memory-database';
import { DemoDataSeeder } from '../src/infrastructure/in-memory/demo-data.seeder';
import { InMemoryOrganizationRepository, InMemoryReferenceRepository, InMemoryUserRepository } from '../src/infrastructure/in-memory/in-memory.repositories';
import { ConsoleEmailChannel, ConsolePushChannel } from '../src/infrastructure/notifications/console-channels';
import { BcryptPasswordHasher } from '../src/infrastructure/security/bcrypt-password-hasher';
import { SystemClock } from '../src/infrastructure/security/system-clock';
import { LocalFileStorage } from '../src/infrastructure/storage/local-file-storage';
import { ReferenceController } from '../src/reference/reference.controller';
import { FakeHasher, MutableClock, photo } from './helpers';

test('справочники видов, пород и окрасов доступны клиенту (FR1-1)', async () => {
  const db = new InMemoryDatabase().seedReference();
  const controller = new ReferenceController(new InMemoryReferenceRepository(db));
  const data = await controller.all();
  assert.ok(data.species.length >= 2);
  assert.ok(data.breeds.length >= 2);
  assert.ok(data.colors.length >= 2);
});

test('проверка работоспособности API возвращает статус ok', async () => {
  const db = new InMemoryDatabase().seedReference();
  const controller = new ReferenceController(new InMemoryReferenceRepository(db));
  const health = await controller.health();
  assert.equal(health.status, 'ok');
  assert.ok(!Number.isNaN(Date.parse(health.time)));
});

test('демонстрационные учётные записи создаются при запуске в режиме memory', async () => {
  const db = new InMemoryDatabase().seedReference();
  const users = new InMemoryUserRepository(db);
  const organizations = new InMemoryOrganizationRepository(db);
  await new DemoDataSeeder(users, organizations, new FakeHasher(), new MutableClock()).onModuleInit();
  assert.equal((await users.findByEmail('owner@petradar.by'))?.role, 'user');
  assert.equal((await users.findByEmail('lapa@shelter.by'))?.role, 'b2b_staff');
  assert.equal((await users.findByEmail('admin@petradar.by'))?.role, 'admin');
  assert.equal((await organizations.listPending()).length, 0);
});

test('BCrypt-хешер проверяет пароль и отвергает неверный (NFR-Q-3)', async () => {
  const hasher = new BcryptPasswordHasher();
  const hash = await hasher.hash('pass12345');
  assert.notEqual(hash, 'pass12345');
  assert.equal(await hasher.verify('pass12345', hash), true);
  assert.equal(await hasher.verify('wrong12345', hash), false);
});

test('системные часы возвращают текущую дату', () => {
  const now = new SystemClock().now();
  assert.ok(now instanceof Date);
  assert.ok(Math.abs(Date.now() - now.getTime()) < 5000);
});

test('файловое хранилище сохраняет фотографию с уникальным ключом (FR1-4)', async () => {
  const dir = await mkdtemp(join(tmpdir(), 'petradar-'));
  try {
    const storage = new LocalFileStorage(loadConfig({ UPLOAD_DIR: dir }));
    const key = await storage.put(photo());
    assert.match(key, /^[0-9a-f-]{36}\.jpg$/);
    assert.deepEqual(await readFile(join(dir, key)), Buffer.from('x'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
});

test('консольные каналы Email и Push реализуют общий интерфейс уведомлений (SI-3)', async () => {
  const user = { id: 1, email: 'owner@petradar.by' } as any;
  assert.equal(new ConsoleEmailChannel().name, 'email');
  assert.equal(new ConsolePushChannel().name, 'push');
  await new ConsoleEmailChannel().send(user, 'Тема', 'Текст');
  await new ConsolePushChannel().send(user, 'Тема', 'Текст');
});
