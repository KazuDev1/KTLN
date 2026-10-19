import { verifyDemo } from './seed-demo';

verifyDemo().catch((error) => {
  console.error(`DEMO VERIFY: FAIL\n${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
});

