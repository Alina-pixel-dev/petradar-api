import assert from 'node:assert/strict';
import { test } from 'node:test';
import { InProcessEventBus } from '../src/infrastructure/events/in-process-event-bus';

test('Observer: все подписчики получают событие, ошибка одного не прерывает остальных', async () => {
  const bus = new InProcessEventBus(); const got: string[] = [];
  bus.subscribe('x', () => { got.push('a'); });
  bus.subscribe('x', () => { throw new Error('сбой'); });
  bus.subscribe('x', async (p) => { got.push(`c:${p.v}`); });
  await bus.emit('x', { v: 1 }); await bus.emit('нет подписчиков', {});
  assert.deepEqual(got, ['a', 'c:1']);
});
