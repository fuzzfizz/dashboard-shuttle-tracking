import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import { registerHooks } from 'node:module';
import { test } from 'node:test';

const dependencies = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === 'mqtt') {
      return { url: 'data:text/javascript,export default { connect: () => globalThis.testBroker }', shortCircuit: true };
    }
    if (specifier === '@supabase/supabase-js') {
      return { url: 'data:text/javascript,export const createClient = () => globalThis.testDatabase', shortCircuit: true };
    }
    return nextResolve(specifier, context);
  },
});
const { startWorker } = await import('./worker.js');
dependencies.deregister();

const midnight = Date.parse('2026-12-18T17:00:00Z');
const vehicleId = 'test-shuttle';

function startFixture(t, brokerUrl = 'mqtt://localhost:1883') {
  let wallClock = midnight + 1000;
  t.mock.method(Date, 'now', () => wallClock);
  const broker = new EventEmitter();
  broker.end = (_force, callback) => callback();
  broker.subscribe = (_topic, options, callback) => {
    (callback ?? options)(null, [{ qos: 0 }]);
  };
  const metrics = new Map();
  const failedDates = [];
  let databaseDown = false;

  globalThis.testBroker = broker;
  globalThis.testDatabase = {
    from(table) {
      const filters = {};
      return {
        select() { return this; },
        eq(column, value) { filters[column] = value; return this; },
        abortSignal() { return this; },
        then(resolve) { return Promise.resolve({ data: [] }).then(resolve); },
        async maybeSingle() {
          if (databaseDown) {
            failedDates.push(filters.date);
            return { error: { message: 'Test database unavailable' } };
          }
          return { data: metrics.get(filters.date) };
        },
        async upsert(row) {
          if (table === 'daily_vehicle_metrics') metrics.set(row.date, row);
          return {};
        },
      };
    },
  };

  const worker = startWorker({ broker: brokerUrl, supabaseUrl: 'http://localhost:54321', supabaseKey: 'fixture' });
  let shutdown;
  const stop = () => shutdown ??= worker.shutdown();
  t.after(stop);

  return {
    async send(timestamp, lat) {
      broker.emit('message', `VehicleTracking/Vehicle/${vehicleId}`, Buffer.from(JSON.stringify({ timestamp, lat, lng: 98.98, speed: 20 })), {});
      await new Promise(setImmediate);
    },
    snapshot: () => worker.getFleetSnapshot()[vehicleId],
    metrics,
    failedDates,
    connected: () => {
      broker.emit('connect');
      return worker.getStats().status === 'connected';
    },
    advance: (milliseconds) => { wallClock += milliseconds; },
    stop,
    setDatabaseDown: (value) => { databaseDown = value; },
  };
}

test('subscribes to the explicitly configured campus broker on MQTT port 1883', (t) => {
  const fixture = startFixture(t, 'mqtt://iot.pharmacy.cmu.ac.th:1883');
  assert.equal(fixture.connected(), true);
});

for (const broker of ['mqtt://other-broker.example:1883', 'mqtt://iot.pharmacy.cmu.ac.th:8883']) {
  test(`rejects plain MQTT on ${broker}`, (t) => {
    const fixture = startFixture(t, broker);
    assert.equal(fixture.connected(), false);
  });
}

test('an older GPS packet cannot move the marker back or increase distance', async (t) => {
  const fixture = startFixture(t);
  await fixture.send(midnight - 15000, 18.79);
  await fixture.send(midnight - 10000, 18.7902);
  await fixture.send(midnight - 5000, 18.7904);
  const latest = fixture.snapshot();

  await fixture.send(midnight - 10000, 18.7902);
  assert.deepEqual(fixture.snapshot(), latest);
});

test('distance does not bridge an hour-long gap in GPS data', async (t) => {
  const fixture = startFixture(t);
  await fixture.send(midnight - 7200000, 18.79);
  await fixture.send(midnight - 3600000, 18.81);

  assert.equal(fixture.snapshot().daily_distance_km, 0);
});

test('midnight preserves pending metrics for the previous Bangkok day during a database error', async (t) => {
  const fixture = startFixture(t);
  fixture.setDatabaseDown(true);
  await fixture.send(midnight - 10000, 18.79);
  await fixture.send(midnight - 5000, 18.7902);
  fixture.advance(5000);
  await fixture.send(midnight + 1000, 18.7902);
  assert.deepEqual(fixture.failedDates, ['2026-12-18']);

  fixture.setDatabaseDown(false);
  await fixture.stop();
  assert.equal(fixture.metrics.get('2026-12-18')?.total_distance_km, 0.0222);
});
