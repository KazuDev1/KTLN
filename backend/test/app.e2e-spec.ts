import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { Test, TestingModule } from '@nestjs/testing';
import { JwtService } from '@nestjs/jwt';
import { PrismaClient } from '@prisma/client';
import request from 'supertest';
import { App } from 'supertest/types';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { Pbkdf2PasswordHasher } from '../src/common/utils/pbkdf2-password-hasher.service';
import { seedAuthData } from '../src/infrastructure/database/seeds/auth.seed';
import { AppModule } from './../src/app.module';

process.env.DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  'postgresql://postgres:postgres@localhost:5433/kltn_backend_test?schema=public';
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'e2e-jwt-secret';
process.env.NODE_ENV = 'test';

interface HealthResponseBody {
  data: {
    environment: string;
    service: string;
    status: string;
    timestamp: string;
  };
  success: boolean;
  timestamp: string;
}

describe('Backend API (e2e)', () => {
  let app: INestApplication<App> | undefined;
  const prisma = new PrismaClient();
  const passwordHasher = new Pbkdf2PasswordHasher();

  beforeEach(async () => {
    await resetDatabase();
    await seedAuthData(prisma, passwordHasher, {
      adminEmail: 'admin.e2e@example.com',
      adminName: 'E2E Admin',
      adminPassword: 'Password123!',
    });

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication();
    app.setGlobalPrefix('api');
    app.enableVersioning({
      type: VersioningType.URI,
      defaultVersion: '1',
    });
    app.useGlobalPipes(
      new ValidationPipe({
        forbidNonWhitelisted: true,
        transform: true,
        whitelist: true,
      }),
    );
    app.useGlobalFilters(new GlobalExceptionFilter());
    app.useGlobalInterceptors(new ResponseInterceptor());
    await app.init();
  });

  it('/api/v1/health (GET)', () => {
    return request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200)
      .expect((response) => {
        const body = response.body as unknown as HealthResponseBody;

        expect(body.success).toBe(true);
        expect(body.data.service).toBe('backend');
        expect(body.data.status).toBe('ok');
        expect(typeof body.data.environment).toBe('string');
        expect(typeof body.data.timestamp).toBe('string');
        expect(typeof body.timestamp).toBe('string');
      });
  });

  it('/api/v1/auth/login (POST)', () => {
    return request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'admin.e2e@example.com',
        password: 'Password123!',
      })
      .expect(201)
      .expect((response) => {
        const body = response.body as unknown as {
          data: {
            accessToken: string;
            refreshToken: string;
            user: { email: string; permissions: string[]; roles: string[] };
          };
          success: boolean;
        };

        expect(body.success).toBe(true);
        expect(typeof body.data.accessToken).toBe('string');
        expect(typeof body.data.refreshToken).toBe('string');
        expect(body.data.user.email).toBe('admin.e2e@example.com');
        expect(body.data.user.roles).toContain('EMPLOYEE');
        expect(body.data.user.roles).toContain('ADMIN');
        expect(body.data.user.permissions).toContain('USER_CREATE');
      });
  });

  it('creates user and prevents duplicate email', async () => {
    const login = await loginAsAdmin();

    const firstCreate = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${login.accessToken}`)
      .send({
        email: 'new.user@example.com',
        name: 'New User',
        password: 'Password123!',
        roles: ['EMPLOYEE'],
      })
      .expect(201);

    const firstCreateBody = firstCreate.body as unknown as {
      data: {
        passwordHash?: string;
      };
    };

    expect(firstCreateBody.data.passwordHash).toBeUndefined();

    await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${login.accessToken}`)
      .send({
        email: 'NEW.USER@example.com',
        name: 'New User',
        password: 'Password123!',
        roles: ['EMPLOYEE'],
      })
      .expect(409);
  });

  it('rotates refresh token and rejects revoked token reuse', async () => {
    const login = await loginAsAdmin();

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({
        refreshToken: login.refreshToken,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({
        refreshToken: login.refreshToken,
      })
      .expect(401);
  });

  it('rejects expired stored refresh token', async () => {
    const admin = await prisma.user.findUniqueOrThrow({
      where: {
        email: 'admin.e2e@example.com',
      },
    });
    const refreshToken = await new JwtService({
      secret: process.env.JWT_SECRET,
    }).signAsync(
      {
        email: admin.email,
        permissions: [],
        roles: ['ADMIN'],
        sub: admin.id,
        tokenType: 'refresh',
      },
      {
        expiresIn: 3600,
      },
    );

    await prisma.refreshToken.create({
      data: {
        expiresAt: new Date(Date.now() - 1000),
        tokenHash: await passwordHasher.hash(refreshToken),
        userId: admin.id,
      },
    });

    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({
        refreshToken,
      })
      .expect(401);
  });

  it('runs auth seed repeatedly without duplicate data', async () => {
    const beforeCounts = await getSeedCounts();

    await seedAuthData(prisma, passwordHasher, {
      adminEmail: 'admin.e2e@example.com',
      adminName: 'E2E Admin',
      adminPassword: 'Password123!',
    });

    await expect(getSeedCounts()).resolves.toEqual(beforeCounts);
  });

  afterEach(async () => {
    await app?.close();
  });

  afterAll(async () => {
    await prisma.$disconnect();
  });

  async function resetDatabase(): Promise<void> {
    await prisma.refreshToken.deleteMany();
    await prisma.userRole.deleteMany();
    await prisma.rolePermission.deleteMany();
    await prisma.userPermission.deleteMany();
    await prisma.user.deleteMany();
    await prisma.role.deleteMany();
    await prisma.permission.deleteMany();
  }

  async function loginAsAdmin(): Promise<{
    accessToken: string;
    refreshToken: string;
  }> {
    const response = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        email: 'admin.e2e@example.com',
        password: 'Password123!',
      })
      .expect(201);
    const body = response.body as unknown as {
      data: {
        accessToken: string;
        refreshToken: string;
      };
    };

    return body.data;
  }

  async function getSeedCounts(): Promise<{
    permissions: number;
    rolePermissions: number;
    roles: number;
    userRoles: number;
    users: number;
  }> {
    const [permissions, rolePermissions, roles, userRoles, users] =
      await Promise.all([
        prisma.permission.count(),
        prisma.rolePermission.count(),
        prisma.role.count(),
        prisma.userRole.count(),
        prisma.user.count(),
      ]);

    return {
      permissions,
      rolePermissions,
      roles,
      userRoles,
      users,
    };
  }
});
