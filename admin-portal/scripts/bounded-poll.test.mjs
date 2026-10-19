import { test } from 'node:test';
import assert from 'node:assert/strict';
import { startBoundedPoll } from '../src/lib/bounded-poll.ts';
const flush = () => new Promise((resolve) => setImmediate(resolve));
function setup(fetch, maxAttempts = 40) {
 const callbacks = []; const values = []; const errors = []; const delays = []; let timedOut = false;
 const stop = startBoundedPoll({ fetch, maxAttempts, running: (value) => value === 'RUNNING',
  onValue: (value) => values.push(value), onError: (error) => errors.push(error), onTimeout: () => { timedOut = true; },
  schedule: (callback, delay) => { callbacks.push(callback); delays.push(delay); return () => { const i = callbacks.indexOf(callback); if(i >= 0) callbacks.splice(i, 1); }; },
 });
 return { callbacks, values, errors, delays, stop, timedOut: () => timedOut };
}
test('keeps polling RUNNING and stops on SUCCESS or FAILED', async () => {
 for (const terminal of ['SUCCESS', 'FAILED']) {
  const states = ['RUNNING', 'RUNNING', terminal]; const state = setup(async () => states.shift());
  while(state.callbacks.length) { state.callbacks.shift()(); await flush(); }
  assert.deepEqual(state.values, ['RUNNING', 'RUNNING', terminal]);
  assert.equal(state.timedOut(), false);
 }
});
test('bounds attempts and backoff', async () => {
 const state = setup(async () => 'RUNNING', 40);
 while(state.callbacks.length) { state.callbacks.shift()(); await flush(); }
 assert.equal(state.values.length, 40); assert.equal(state.timedOut(), true);
 assert(state.delays.every((delay) => delay >= 1500 && delay <= 10000));
});
test('does not overlap requests or update after unmount', async () => {
 let resolve; const state = setup(() => new Promise((r) => { resolve = r; }));
 state.callbacks.shift()(); await flush(); assert.equal(state.callbacks.length, 0);
 state.stop(); resolve('RUNNING'); await flush(); assert.deepEqual(state.values, []); assert.equal(state.callbacks.length, 0);
});
test('surfaces a fetch error and stops', async () => {
 const error = new Error('unavailable'); const state = setup(async () => { throw error; });
 state.callbacks.shift()(); await flush(); assert.deepEqual(state.errors, [error]); assert.equal(state.callbacks.length, 0);
});
