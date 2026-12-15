import {
  ApplicationConsoleLogger,
  assignRequestId,
} from '@common/logger/application-console-logger';
import { observeRequests } from './modules/health/operations';
import { ValidationPipe, VersioningType } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { NestFactory } from '@nestjs/core';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { config as loadEnvironment } from 'dotenv';
import helmet from 'helmet';
import { requestBodyParser } from '@common/security/request-body-parser';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { GlobalExceptionFilter } from '@common/filters/global-exception.filter';
import { ResponseInterceptor } from '@common/interceptors/response.interceptor';
import { validateEnv } from '@config/index';
import {
  acceptanceMode,
  acceptanceRequestAllowed,
} from '@config/admin-acceptance';
import type { Request, Response, NextFunction } from 'express';

function loadAndValidateEnvironment(): void {
  // Support both Nest CLI source execution and the compiled dist/src entry point.
  const environmentFile = [
    resolve(process.cwd(), '.env'),
    resolve(__dirname, '..', '.env'),
    resolve(__dirname, '..', '..', '.env'),
  ].find((candidate) => existsSync(candidate));

  if (environmentFile) {
    loadEnvironment({ path: environmentFile, quiet: true });
  }

  validateEnv(process.env);
}

async function bootstrap() {
  loadAndValidateEnvironment();
  // Delay module evaluation until configuration has been validated.
  const { AppModule } = await import('./app.module.js');
  const app = await NestFactory.create(AppModule, {
    bodyParser: false,
    logger: new ApplicationConsoleLogger(),
  });
  const mode = acceptanceMode();
  const configService = app.get(ConfigService);
  const port = configService.get<number>('app.port', 3000);
  const corsOrigin = configService.get<string>('app.corsOrigin', '*');
  const corsOrigins = corsOrigin
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);
  const docsEnabled = configService.get<boolean>('app.docsEnabled', true);
  const docsPath = configService.get<string>('app.docsPath', 'docs');

  app.setGlobalPrefix('api');
  app.enableVersioning({
    type: VersioningType.URI,
    defaultVersion: '1',
  });
  app.use(assignRequestId);
  app.use(observeRequests);
  app.use(helmet());
  app.enableCors({
    allowedHeaders: ['Authorization', 'Content-Type', 'X-P2P-CSRF'],
    credentials: !corsOrigins.includes('*'),
    methods: ['GET', 'HEAD', 'OPTIONS', 'POST', 'PUT', 'PATCH', 'DELETE'],
    origin: corsOrigins.includes('*') ? '*' : corsOrigins,
  });
  app.use(
    requestBodyParser(
      configService.get<number>('storage.maxSupportingDocumentSizeBytes'),
    ),
  );
  if (mode !== 'off')
    app.use((req: Request, res: Response, next: NextFunction) => {
      if (!acceptanceRequestAllowed(mode, req.method, req.path)) {
        res
          .status(403)
          .json({ error: 'ADMIN_ACCEPTANCE_WRITE_OR_ROUTE_BLOCKED' });
        return;
      }
      next();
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

  if (docsEnabled) {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('P2P Lending API')
      .setDescription(
        'Modular Borrower and Investor APIs for the P2P Lending platform.',
      )
      .setVersion('1.0')
      .build();
    const document = SwaggerModule.createDocument(app, swaggerConfig);

    SwaggerModule.setup(`api/${docsPath}`, app, document);
  }

  if (mode !== 'off') await app.listen(port, '127.0.0.1');
  else await app.listen(port);
}

void bootstrap();
