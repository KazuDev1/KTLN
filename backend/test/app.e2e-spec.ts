import {
  INestApplication,
  ValidationPipe,
  VersioningType,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test, TestingModule } from '@nestjs/testing';
import { Connection, createConnection, Model } from 'mongoose';
import request from 'supertest';
import { App } from 'supertest/types';
import { GlobalExceptionFilter } from '../src/common/filters/global-exception.filter';
import { ResponseInterceptor } from '../src/common/interceptors/response.interceptor';
import { Pbkdf2PasswordHasher } from '../src/common/utils/pbkdf2-password-hasher.service';
import {
  DATABASE_MODELS,
  PermissionDefinition,
  RefreshToken,
  RoleDefinition,
  User,
} from '../src/infrastructure/database/schemas/database.schemas';
import { seedAuthData } from '../src/infrastructure/database/seeds/auth.seed';
import { AppModule } from '../src/app.module';

const testDbName = `p2p_lending_e2e_${process.pid}`;

process.env.MONGODB_URI =
  process.env.TEST_MONGODB_URI ??
  `mongodb://127.0.0.1:27017/${testDbName}?replicaSet=rs0`;
process.env.MONGODB_DB_NAME = testDbName;
process.env.JWT_SECRET = process.env.JWT_SECRET ?? 'e2e-jwt-secret';
process.env.NODE_ENV = 'test';

describe('Backend API (e2e)', () => {
  let app: INestApplication<App>;
  let connection: Connection;
  let users: Model<User>;
  let roles: Model<RoleDefinition>;
  let permissions: Model<PermissionDefinition>;
  let refreshTokens: Model<RefreshToken>;
  const passwordHasher = new Pbkdf2PasswordHasher();

  beforeAll(async () => {
    connection = await createConnection(process.env.MONGODB_URI as string, {
      dbName: process.env.MONGODB_DB_NAME,
    }).asPromise();
    for (const definition of DATABASE_MODELS) {
      connection.model(definition.name, definition.schema);
    }
    users = connection.model<User>(User.name);
    roles = connection.model<RoleDefinition>(RoleDefinition.name);
    permissions = connection.model<PermissionDefinition>(
      PermissionDefinition.name,
    );
    refreshTokens = connection.model<RefreshToken>(RefreshToken.name);
  });

  afterAll(async () => {
    if (connection?.db) {
      await connection.dropDatabase();
    }
    if (connection?.readyState === 1) {
      await connection.close();
    }
  });

  beforeEach(async () => {
    await connection.dropDatabase();
    await seedAuthData({ permissions, roles, users }, passwordHasher, {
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
      defaultVersion: '1',
      type: VersioningType.URI,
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

  it('/api/v1/health (GET)', async () => {
    const response = await request(app.getHttpServer())
      .get('/api/v1/health')
      .expect(200);
    const body = response.body as unknown as {
      data: { service: string; status: string };
      success: boolean;
    };
    expect(body.success).toBe(true);
    expect(body.data.service).toBe('backend');
    expect(body.data.status).toBe('ok');
  });

  it('/api/v1/auth/login (POST)', async () => {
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
    const createdBody = firstCreate.body as unknown as {
      data: { passwordHash?: string };
    };
    expect(createdBody.data.passwordHash).toBeUndefined();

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
      .send({ refreshToken: login.refreshToken })
      .expect(201);
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: login.refreshToken })
      .expect(401);
  });

  it('rejects expired stored refresh token', async () => {
    const admin = await users
      .findOne({ email: 'admin.e2e@example.com' })
      .orFail()
      .exec();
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
      { expiresIn: 3600 },
    );
    await refreshTokens.create({
      expiresAt: new Date(Date.now() - 1000),
      tokenHash: await passwordHasher.hash(refreshToken),
      userId: admin.id,
    });
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken })
      .expect(401);
  });

  it('runs auth seed repeatedly without duplicate data', async () => {
    const beforeCounts = await getSeedCounts();
    await seedAuthData({ permissions, roles, users }, passwordHasher, {
      adminEmail: 'admin.e2e@example.com',
      adminName: 'E2E Admin',
      adminPassword: 'Password123!',
    });
    await expect(getSeedCounts()).resolves.toEqual(beforeCounts);
  });

  afterEach(async () => {
    await app.close();
  });

  afterAll(async () => {
    await connection.close();
  });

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
    roles: number;
    users: number;
  }> {
    const [permissionCount, roleCount, userCount] = await Promise.all([
      permissions.countDocuments(),
      roles.countDocuments(),
      users.countDocuments(),
    ]);
    return {
      permissions: permissionCount,
      roles: roleCount,
      users: userCount,
    };
  }
});
