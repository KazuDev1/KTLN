// Drain each bounded batch before fetching more records or releasing the lease.
export async function forEachServicingItem<T>(
  source: AsyncIterable<T> | Iterable<T>,
  ownsLease: () => boolean,
  work: (item: T) => Promise<void>,
  concurrency = Number(process.env.SERVICING_CONCURRENCY ?? 4),
) {
  const size =
    Number.isSafeInteger(concurrency) && concurrency > 0
      ? Math.min(concurrency, 8)
      : 1;
  let batch: T[] = [];
  async function drain() {
    if (!ownsLease()) throw new Error('Servicing lease expired');
    const results = await Promise.allSettled(batch.map(work));
    const error = results.find((result) => result.status === 'rejected');
    if (error) throw error.reason;
    batch = [];
  }
  for await (const item of source) {
    batch.push(item);
    if (batch.length === size) await drain();
  }
  if (batch.length) await drain();
}
