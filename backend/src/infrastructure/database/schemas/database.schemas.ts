import { AuditLog, AuditLogSchema } from './audit';

export * from './audit';
export const DATABASE_MODELS = [
  { name: AuditLog.name, schema: AuditLogSchema },
];






