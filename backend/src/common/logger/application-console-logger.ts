import { ConsoleLogger, type LogLevel } from '@nestjs/common';
import { AsyncLocalStorage } from 'node:async_hooks';
import { randomUUID } from 'node:crypto';
import type { RequestHandler } from 'express';

const requestContext = new AsyncLocalStorage<string>();

export const assignRequestId: RequestHandler = (_req, res, next) => {
  const id = randomUUID();
  res.setHeader('X-Request-Id', id);
  requestContext.run(id, next);
};

export function requestId() {
  return requestContext.getStore();
}

function sanitizeText(text: string) {
  return text
    .replace(
      /([?&](?:code|state|key|token|signature|x-amz-signature)=)[^&\s]*/gi,
      '$1[redacted]',
    )
    .replace(/\b(?:Bearer|Basic)\s+[^\s,;]+/gi, '[redacted]')
    .replace(
      /\b(?:eyJ[\w-]+\.[\w-]+\.[\w-]+|AIza[\w-]{20,}|AQ\.[\w-]{8,})/g,
      '[redacted]',
    )
    .replace(
      /["']?(?:otp|pin|cccd|citizenId|password|secret|api[_-]?key|authorization|(?:access|refresh)[_-]?token|token)["']?\s*[:=]\s*(?:"[^"]*"|'[^']*'|[^\s,;]+)/gi,
      '[redacted]',
    )
    .replace(/\b\d{6,}\b/g, '[redacted]')
    .replace(/[\r\n]+/g, ' ');
}

export function safeLogEntry(value: unknown) {
  const correlationId = requestId();
  if (typeof value === 'string')
    return { correlationId, message: sanitizeText(value) };
  if (value instanceof Error)
    return { correlationId, event: 'application.error' };
  const fields: Record<string, unknown> = { correlationId };
  if (value && typeof value === 'object') {
    const data = value as Record<string, unknown>;
    for (const name of [
      'event',
      'code',
      'provider',
      'method',
      'route',
      'status',
      'durationMs',
      'failed',
      'debtGroupFailures',
      'at',
    ]) {
      const field = data[name];
      if (typeof field === 'number') fields[name] = field;
      if (typeof field === 'string') fields[name] = sanitizeText(field);
    }
  }
  return fields;
}

export class ApplicationConsoleLogger extends ConsoleLogger {
  protected override printMessages(
    messages: unknown[],
    context?: string,
    level?: LogLevel,
    stream?: 'stdout' | 'stderr',
  ) {
    super.printMessages(
      messages.map(safeLogEntry),
      context && sanitizeText(context),
      level,
      stream,
    );
  }

  protected override printStackTrace(stack: string) {
    // Preserve locations for diagnosis without printing the provider's exception message.
    const frames = stack
      .split('\n')
      .filter((line) => /^\s+at /.test(line))
      .map(sanitizeText);
    if (frames.length) super.printStackTrace(frames.join('\n'));
  }
}
