import { Injectable, Logger, Scope } from '@nestjs/common';

@Injectable({ scope: Scope.TRANSIENT })
export class AppLogger extends Logger {
  constructor(context?: string) {
    super(context ?? 'App');
  }

  setContext(context: string): this {
    (this as any).context = context;
    return this;
  }

  static forContext(context: string | Function): AppLogger {
    const contextName = typeof context === 'function' ? context.name : context;
    return new AppLogger(contextName);
  }


}

export function createLogger(context: string | Function): AppLogger {
  return AppLogger.forContext(context);
}
