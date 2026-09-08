import { NestFactory } from '@nestjs/core';
import { AppModule } from '../src/app.module';
import { LoanService } from '../src/modules/loan/loan.service';

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn', 'log'],
  });
  try {
    const result = await app.get(LoanService).reconcileLegacyDisbursementDecisions();
    console.log(JSON.stringify(result));
  } finally {
    await app.close();
  }
}

void main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
