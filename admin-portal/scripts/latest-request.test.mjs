import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createLatestRequest } from '../src/lib/latest-request.ts';
test('A response cannot replace B details when requests resolve in reverse order', async () => {
 const gate = createLatestRequest(); const applied = []; let resolveA; let resolveB;
 const fetch = (id, promise) => { const current = gate.begin(id); return promise.then((value) => { if (current()) applied.push(value); }); };
 const a = fetch('A', new Promise((r) => { resolveA = r; }));
 gate.select('B'); const b = fetch('B', new Promise((r) => { resolveB = r; }));
 resolveB('B'); await b; resolveA('A'); await a; assert.deepEqual(applied, ['B']);
});
test('switching selection invalidates A even before B fetch starts', () => {
 const gate = createLatestRequest(); const a = gate.begin('A'); gate.select('B'); assert.equal(a(), false);
});
test('refresh and unmount invalidate earlier responses', () => {
 const gate = createLatestRequest(); const first = gate.begin('A'); const second = gate.begin('A');
 assert.equal(first(), false); assert.equal(second(), true); gate.invalidate(); assert.equal(second(), false);
});
