import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { AiConfigMigrationService } from '../src/modules/ai-platform/ai-config-migration.service';

async function main() {
  const isRollback = process.argv.includes('--down');
  const force = process.argv.includes('--force');

  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const migration = app.get(AiConfigMigrationService);
    const result = isRollback
      ? await migration.rollbackToLegacy('cli-rollback')
      : await migration.migrateUp({ force });
    console.log(JSON.stringify(result, null, 2));
  } finally {
    await app.close();
  }
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
