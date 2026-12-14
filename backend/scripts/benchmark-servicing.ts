import { forEachServicingItem } from '../src/modules/loan/servicing-pool';
import { strict as assert } from 'node:assert';
async function measure(count: number, concurrency: number) {
  const start = performance.now();
  let active = 0,
    peak = 0,
    done = 0;
  await forEachServicingItem(
    Array.from({ length: count }, (_, i) => i),
    () => true,
    async (id) => {
      peak = Math.max(peak, ++active);
      await new Promise<void>((resolve) => setImmediate(resolve));
      assert(id >= 0);
      active--;
      done++;
    },
    concurrency,
  );
  assert.equal(done, count);
  assert(peak <= concurrency);
  console.log({
    count,
    concurrency,
    peak,
    ms: Math.round(performance.now() - start),
  });
}
void (async () => {
  for (const n of [10000, 100000]) for (const k of [1, 4]) await measure(n, k);
})();
