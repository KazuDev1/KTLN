/** Isolated UI verification only. Never starts application workers or uses the application DB. */
import 'dotenv/config';
import { existsSync } from 'node:fs';
import { Module, ValidationPipe, VersioningType } from '@nestjs/common';
import { NestFactory, Reflector } from '@nestjs/core';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { createConnection } from 'mongoose';
import { AuthService } from '@modules/auth/auth.service';
import { StaffAuthorizationService } from '@modules/auth/staff-authorization.service';
import { StaffRolePolicy, StaffRolePolicySchema } from '@modules/auth/schemas/staff-role-policy.schema';
import { StaffUser, StaffUserSchema } from '@modules/staff/schemas/staff-user.schema';
import { StaffRefreshToken, StaffRefreshTokenSchema } from '@modules/staff/schemas/staff-refresh-token.schema';
import { StaffAuthService } from '@modules/staff/staff-auth.service';
import { StaffAuthController } from '@modules/staff/staff-auth.controller';
import { StaffRolesController } from '@modules/staff/staff-roles.controller';
import { StaffRolesService } from '@modules/staff/staff-roles.service';
import { AuditLog, AuditLogSchema } from '@infra/database/schemas/audit/audit-log.schema';
import { Pbkdf2PasswordHasher } from '@common/utils/pbkdf2-password-hasher.service';
import { JwtAuthGuard } from '@common/guards/jwt-auth.guard';
import { PrincipalTypeGuard } from '@common/guards/principal-type.guard';
import { RolesGuard } from '@common/guards/roles.guard';
import { PermissionsGuard } from '@common/guards/permissions.guard';
import { ResponseInterceptor } from '@common/interceptors/response.interceptor';
import { GlobalExceptionFilter } from '@common/filters/global-exception.filter';

async function main() {
  const uri = process.env.MONGODB_URI;
  if (process.env.STAFF_RBAC_UI_TEST !== '1' || process.env.NODE_ENV === 'production' || !uri || !['localhost', '127.0.0.1', '::1'].includes(new URL(uri).hostname)) throw new Error('SAFE_LOCAL_UI_TEST_FLAG_REQUIRED');
  const dbName = `staff_rbac_ui_test_${Date.now()}_${process.pid}`;
  const db = await createConnection(uri, { dbName, serverSelectionTimeoutMS: 5000 }).asPromise();
  const topology = await db.db!.admin().command({ hello: 1 });
  if (!topology.setName || !topology.isWritablePrimary) { await db.close(); throw new Error('LOCAL_TEST_REPLICA_REQUIRED'); }
  const users = db.model(StaffUser.name, StaffUserSchema);
  const refresh = db.model(StaffRefreshToken.name, StaffRefreshTokenSchema);
  const audit = db.model(AuditLog.name, AuditLogSchema);
  const policies = db.model(StaffRolePolicy.name, StaffRolePolicySchema);
  await policies.createCollection();
  await Promise.all([users.init(), refresh.init(), audit.init()]);
  const hasher = new Pbkdf2PasswordHasher();
  await users.create([
    { id: 'rbac-ui-admin', email: 'admin@rbac-test.invalid', fullName: 'RBAC Test Admin', role: 'ADMIN', status: 'ACTIVE', passwordHash: await hasher.hash('UiTestAdmin2026!') },
    { id: 'rbac-ui-employee', email: 'employee@rbac-test.invalid', fullName: 'RBAC Test Employee', role: 'EMPLOYEE', status: 'ACTIVE', passwordHash: await hasher.hash('UiTestEmployee2026!') },
  ]);
  const authorization = new StaffAuthorizationService(policies, audit);
  const jwt = new JwtService({ secret: 'isolated-ui-test-only-signing-key' });
  const staffAuth = new StaffAuthService(jwt, users, refresh, audit, hasher, authorization);
  const auth = Object.assign(Object.create(AuthService.prototype), { jwtService: jwt, staffUsers: users, staffRefreshTokens: refresh, staffAuthorization: authorization }) as AuthService;
  @Module({
    controllers: [StaffAuthController, StaffRolesController],
    providers: [
      { provide: StaffAuthorizationService, useValue: authorization },
      { provide: StaffRolesService, useValue: new StaffRolesService(users, authorization) },
      { provide: StaffAuthService, useValue: staffAuth },
      { provide: ConfigService, useValue: new ConfigService({ app: { environment: 'development' } }) },
    ],
  })
  class PreviewModule {}
  const app = await NestFactory.create(PreviewModule, { logger: false });
  app.enableCors({ origin: 'http://localhost:3002', credentials: true });
  app.setGlobalPrefix('api');
  app.enableVersioning({ type: VersioningType.URI, defaultVersion: '1' });
  const reflector = new Reflector();
  app.useGlobalGuards(new JwtAuthGuard(auth, reflector), new PrincipalTypeGuard(reflector), new RolesGuard(reflector), new PermissionsGuard(reflector));
  app.useGlobalPipes(new ValidationPipe({ transform: true, whitelist: true, forbidNonWhitelisted: true }));
  app.useGlobalInterceptors(new ResponseInterceptor());
  app.useGlobalFilters(new GlobalExceptionFilter());
  app.use((req: {method: string; url: string}, res: {status: (code: number) => {json: (body: unknown) => void}}, next: () => void) => {
    if (req.method === 'PUT' && req.url.endsWith('/permissions') && process.env.RBAC_UI_FAIL_FILE && existsSync(process.env.RBAC_UI_FAIL_FILE)) {
      res.status(503).json({ success: false, error: { message: 'Lỗi lưu thử nghiệm. Bản nháp phải được giữ lại.' } });
    } else next();
  });
  await app.listen(3312, '127.0.0.1');
  console.log(`RBAC_UI_READY database=${dbName} port=3312`);
  const shutdown = async () => { await app.close(); await db.close(); process.exit(0); };
  process.on('SIGINT', () => void shutdown());
  process.on('SIGTERM', () => void shutdown());
}
void main().catch((error: Error) => { console.error(error.message); process.exit(1); });
