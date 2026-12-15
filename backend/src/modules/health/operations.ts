import { Logger } from '@nestjs/common';
import type { RequestHandler } from 'express';

const log = new Logger('Operations');
let requests = 0,
  slow = 0,
  errors = 0;
let lastSync:
  { at: string; failed: number; debtGroupFailures: number } | undefined;
export function recordSync(failed: number, debtGroupFailures: number) {
  lastSync = { at: new Date().toISOString(), failed, debtGroupFailures };
  if (failed || debtGroupFailures)
    log.warn({ event: 'servicing_failed', ...lastSync });
}
export const observeRequests: RequestHandler = (req, res, next) => {
  const start = performance.now();
  res.once('finish', () => {
    requests++;
    if (res.statusCode >= 500) errors++;
    const durationMs = Math.round(performance.now() - start);
    if (durationMs >= 1000) {
      slow++;
      log.warn({
        event: 'slow_api',
        method: req.method,
        route: req.route?.path,
        durationMs,
      });
    }
  });
  next();
};
export function metrics() {
  return {
    uptimeSeconds: process.uptime(),
    cpuMicroseconds: process.cpuUsage(),
    memoryBytes: process.memoryUsage(),
    requests,
    slow,
    errors,
    lastSync,
  };
}
