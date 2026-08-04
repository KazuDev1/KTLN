import { Injectable, Logger, Scope } from '@nestjs/common';

@Injectable({ scope: Scope.TRANSIENT })
export class AppLogger extends Logger {
  constructor(context?: string) {
    super(context ?? 'App');
  }

  setContext(context: string): this {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    (this as any).context = context;
    return this;
  }

  static forContext(context: string | Function): AppLogger {
    const contextName = typeof context === 'function' ? context.name : context;
    return new AppLogger(contextName);
  }

  logAction(action: string, details?: Record<string, unknown>): void {
    const detailString = details ? ` | ${JSON.stringify(details)}` : '';
    this.log(`[${action}]${detailString}`);
  }

  logSuccess(action: string, details?: Record<string, unknown>): void {
    const detailString = details ? ` | ${JSON.stringify(details)}` : '';
    this.log(`[${action}] SUCCESS${detailString}`);
  }

  logFailure(action: string, error: unknown, details?: Record<string, unknown>): void {
    const message = error instanceof Error ? error.message : String(error);
    const detailString = details ? ` | Details: ${JSON.stringify(details)}` : '';
    this.warn(`[${action}] FAILED: ${message}${detailString}`);
  }
}

export function createLogger(context: string | Function): AppLogger {
  return AppLogger.forContext(context);
}
