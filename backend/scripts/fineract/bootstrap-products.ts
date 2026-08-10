#!/usr/bin/env ts-node
/**
 * Fineract Product Bootstrap — Phase 04.5
 *
 * Creates the minimum Fineract products required by the P2P system.
 * IDEMPOTENT: safe to run multiple times. Identifies products by shortName.
 *
 * Usage:
 *   npm run fineract:bootstrap
 *   npm run fineract:bootstrap -- --dry-run
 *   npm run fineract:bootstrap -- --reconcile
 *
 * Environment variables (same as backend):
 *   FINERACT_BASE_URL, FINERACT_USERNAME, FINERACT_PASSWORD, FINERACT_TENANT_ID
 *
 * MUST NOT run at application startup.
 * MUST NOT be used in production without explicit review.
 */

import 'dotenv/config';
import {
  fineractGet,
  fineractPost,
  fineractPut,
  verifyConnection,
} from './fineract-api';
import {
  P2P_CONSUMER_LOAN_PRODUCT,
  P2P_WALLET_SAVINGS_PRODUCT,
} from './product-definitions';

// ============================================================
// Types
// ============================================================

interface FineractResourceResponse {
  resourceId: number;
}

interface FineractSavingsProductSummary {
  id: number;
  name: string;
  shortName?: string;
  currency?: { code: string };
  nominalAnnualInterestRate?: number;
  allowOverdraft?: boolean;
  accountingRule?: { id: number };
}

interface FineractLoanProductSummary {
  id: number;
  name: string;
  shortName?: string;
  status?: string;
  currency?: { code: string };
  principal?: number;
  minPrincipal?: number;
  maxPrincipal?: number;
  numberOfRepayments?: number;
  minNumberOfRepayments?: number;
  maxNumberOfRepayments?: number;
  repaymentEvery?: number;
  repaymentFrequencyType?: { id: number; code: string; value: string };
  interestRatePerPeriod?: number;
  interestRateFrequencyType?: { id: number; code: string; value: string };
  amortizationType?: { id: number; code: string; value: string };
  interestType?: { id: number; code: string; value: string };
}

interface BootstrapResult {
  savingsProducts: Array<{
    name: string;
    shortName: string;
    id: number;
    action: 'CREATED' | 'FOUND' | 'DRIFT';
  }>;
  loanProducts: Array<{
    name: string;
    shortName: string;
    id: number;
    action: 'CREATED' | 'FOUND' | 'DRIFT';
  }>;
  smokeTest: 'PASS' | 'FAIL' | 'SKIPPED';
  errors: string[];
}

// ============================================================
// CLI flags
// ============================================================

const args = process.argv.slice(2);
const DRY_RUN = args.includes('--dry-run');
const RECONCILE = args.includes('--reconcile');

// ============================================================
// Logging helpers
// ============================================================

function log(tag: string, message: string) {
  const color =
    tag === 'CREATED'
      ? '\x1b[32m'
      : tag === 'FOUND'
        ? '\x1b[33m'
        : tag === 'DRIFT'
          ? '\x1b[31m'
          : tag === 'ERROR'
            ? '\x1b[31m'
            : tag === 'PASS'
              ? '\x1b[32m'
              : tag === 'FAIL'
                ? '\x1b[31m'
                : tag === 'DRY-RUN'
                  ? '\x1b[36m'
                  : '\x1b[37m';
  console.log(`${color}[${tag}]\x1b[0m ${message}`);
}

// ============================================================
// Environment safety
// ============================================================

function validateEnvironment(): void {
  const nodeEnv = process.env.NODE_ENV ?? 'development';
  if (nodeEnv === 'production') {
    throw new Error(
      'REFUSED: Cannot run fineract:bootstrap in production. Set NODE_ENV to development.',
    );
  }

  // Verify required env vars exist (don't log values)
  const requiredVars = [
    'FINERACT_BASE_URL',
    'FINERACT_USERNAME',
    'FINERACT_PASSWORD',
    'FINERACT_TENANT_ID',
  ];
  const missing = requiredVars.filter((k) => !process.env[k]);
  if (missing.length > 0) {
    throw new Error(
      `Missing required environment variables: ${missing.join(', ')}`,
    );
  }

  log(
    'INFO',
    `Environment: ${nodeEnv} | Tenant: ${process.env.FINERACT_TENANT_ID}`,
  );
  log(
    'INFO',
    `Fineract URL: ${process.env.FINERACT_BASE_URL?.replace(/\/+$/, '')}`,
  );
  if (DRY_RUN) log('DRY-RUN', 'Dry-run mode — no changes will be made');
  if (RECONCILE) log('INFO', 'Reconcile mode — will update drifted products');
}

// ============================================================
// Currency activation
// ============================================================

async function ensureCurrencyActivated(): Promise<void> {
  log('INFO', 'Checking VND currency activation...');
  const data = await fineractGet<{
    selectedCurrencyOptions?: Array<{ code: string }>;
  }>('/currencies?fields=selectedCurrencyOptions');

  const selected =
    data.selectedCurrencyOptions?.map((c) => c.code) ?? [];
  if (selected.includes('VND')) {
    log('FOUND', 'VND currency already activated');
    return;
  }

  if (DRY_RUN) {
    log('DRY-RUN', 'Would activate VND currency');
    return;
  }

  const currencies = [...new Set([...selected, 'VND'])];
  await fineractPut('/currencies', { currencies });
  log('CREATED', 'VND currency activated');
}

// ============================================================
// Savings Products
// ============================================================

async function ensureSavingsProducts(
  result: BootstrapResult,
): Promise<void> {
  log('INFO', 'Ensuring savings products...');
  const allProducts =
    await fineractGet<FineractSavingsProductSummary[]>('/savingsproducts');

  const def = P2P_WALLET_SAVINGS_PRODUCT;
  const existing = allProducts.find((p) => p.shortName === def.shortName);

  if (existing) {
    // Verify critical fields
    const drifts: string[] = [];
    if (existing.currency?.code !== def.currencyCode) {
      drifts.push(
        `currency: ${existing.currency?.code} ≠ ${def.currencyCode}`,
      );
    }
    if (
      existing.nominalAnnualInterestRate !== undefined &&
      existing.nominalAnnualInterestRate !== def.nominalAnnualInterestRate
    ) {
      drifts.push(
        `interest: ${existing.nominalAnnualInterestRate} ≠ ${def.nominalAnnualInterestRate}`,
      );
    }
    if (
      existing.allowOverdraft !== undefined &&
      existing.allowOverdraft !== def.allowOverdraft
    ) {
      drifts.push(
        `overdraft: ${existing.allowOverdraft} ≠ ${def.allowOverdraft}`,
      );
    }

    if (drifts.length > 0) {
      log(
        'DRIFT',
        `Savings "${def.name}" (ID: ${existing.id}) has configuration drift:`,
      );
      drifts.forEach((d) => log('DRIFT', `  - ${d}`));

      if (RECONCILE && !DRY_RUN) {
        log('INFO', `Reconciling savings product "${def.name}"...`);
        await fineractPut(`/savingsproducts/${existing.id}`, {
          ...def,
        });
        log('CREATED', `Savings "${def.name}" reconciled (ID: ${existing.id})`);
      } else if (RECONCILE && DRY_RUN) {
        log('DRY-RUN', `Would reconcile savings "${def.name}"`);
      } else {
        log(
          'DRIFT',
          'Use --reconcile flag to update. Skipping.',
        );
      }

      result.savingsProducts.push({
        name: def.name,
        shortName: def.shortName,
        id: existing.id,
        action: 'DRIFT',
      });
    } else {
      log('FOUND', `Savings "${def.name}" (ID: ${existing.id}) — config OK`);
      result.savingsProducts.push({
        name: def.name,
        shortName: def.shortName,
        id: existing.id,
        action: 'FOUND',
      });
    }
    return;
  }

  // Create new
  if (DRY_RUN) {
    log('DRY-RUN', `Would create savings "${def.name}"`);
    result.savingsProducts.push({
      name: def.name,
      shortName: def.shortName,
      id: 0,
      action: 'CREATED',
    });
    return;
  }

  const created = await fineractPost<FineractResourceResponse>(
    '/savingsproducts',
    { ...def },
  );
  log(
    'CREATED',
    `Savings "${def.name}" (ID: ${created.resourceId})`,
  );
  result.savingsProducts.push({
    name: def.name,
    shortName: def.shortName,
    id: created.resourceId,
    action: 'CREATED',
  });
}

// ============================================================
// Loan Products
// ============================================================

async function ensureLoanProducts(
  result: BootstrapResult,
): Promise<void> {
  log('INFO', 'Ensuring loan products...');
  const allProducts =
    await fineractGet<FineractLoanProductSummary[]>('/loanproducts');

  const def = P2P_CONSUMER_LOAN_PRODUCT;
  const existing = allProducts.find((p) => p.shortName === def.shortName);

  if (existing) {
    // Verify critical fields
    const drifts: string[] = [];
    if (existing.currency?.code !== def.currencyCode) {
      drifts.push(
        `currency: ${existing.currency?.code} ≠ ${def.currencyCode}`,
      );
    }
    if (existing.minPrincipal !== def.minPrincipal) {
      drifts.push(
        `minPrincipal: ${existing.minPrincipal} ≠ ${def.minPrincipal}`,
      );
    }
    if (existing.maxPrincipal !== def.maxPrincipal) {
      drifts.push(
        `maxPrincipal: ${existing.maxPrincipal} ≠ ${def.maxPrincipal}`,
      );
    }
    if (existing.minNumberOfRepayments !== def.minNumberOfRepayments) {
      drifts.push(
        `minRepayments: ${existing.minNumberOfRepayments} ≠ ${def.minNumberOfRepayments}`,
      );
    }
    if (existing.maxNumberOfRepayments !== def.maxNumberOfRepayments) {
      drifts.push(
        `maxRepayments: ${existing.maxNumberOfRepayments} ≠ ${def.maxNumberOfRepayments}`,
      );
    }
    if (existing.repaymentEvery !== def.repaymentEvery) {
      drifts.push(
        `repaymentEvery: ${existing.repaymentEvery} ≠ ${def.repaymentEvery}`,
      );
    }
    if (existing.interestRatePerPeriod !== def.interestRatePerPeriod) {
      drifts.push(
        `interestRate: ${existing.interestRatePerPeriod} ≠ ${def.interestRatePerPeriod}`,
      );
    }

    if (drifts.length > 0) {
      log(
        'DRIFT',
        `Loan "${def.name}" (ID: ${existing.id}) has configuration drift:`,
      );
      drifts.forEach((d) => log('DRIFT', `  - ${d}`));

      if (RECONCILE && !DRY_RUN) {
        log('INFO', `Reconciling loan product "${def.name}"...`);
        await fineractPut(`/loanproducts/${existing.id}`, {
          ...def,
        });
        log('CREATED', `Loan "${def.name}" reconciled (ID: ${existing.id})`);
      } else if (RECONCILE && DRY_RUN) {
        log('DRY-RUN', `Would reconcile loan "${def.name}"`);
      } else {
        log(
          'DRIFT',
          'Use --reconcile flag to update. Skipping.',
        );
      }

      result.loanProducts.push({
        name: def.name,
        shortName: def.shortName,
        id: existing.id,
        action: 'DRIFT',
      });
    } else {
      log('FOUND', `Loan "${def.name}" (ID: ${existing.id}) — config OK`);
      result.loanProducts.push({
        name: def.name,
        shortName: def.shortName,
        id: existing.id,
        action: 'FOUND',
      });
    }
    return;
  }

  // Create new
  if (DRY_RUN) {
    log('DRY-RUN', `Would create loan "${def.name}"`);
    result.loanProducts.push({
      name: def.name,
      shortName: def.shortName,
      id: 0,
      action: 'CREATED',
    });
    return;
  }

  const created = await fineractPost<FineractResourceResponse>(
    '/loanproducts',
    { ...def },
  );
  log(
    'CREATED',
    `Loan "${def.name}" (ID: ${created.resourceId})`,
  );
  result.loanProducts.push({
    name: def.name,
    shortName: def.shortName,
    id: created.resourceId,
    action: 'CREATED',
  });
}

// ============================================================
// Smoke test: calculateLoanSchedule
// ============================================================

async function smokeTestLoanSchedule(
  result: BootstrapResult,
): Promise<void> {
  if (DRY_RUN) {
    log('DRY-RUN', 'Skipping smoke test in dry-run mode');
    result.smokeTest = 'SKIPPED';
    return;
  }

  const loanProduct = result.loanProducts[0];
  if (!loanProduct || loanProduct.id === 0) {
    log('INFO', 'Skipping smoke test — no loan product ID available');
    result.smokeTest = 'SKIPPED';
    return;
  }

  log('INFO', `Smoke testing calculateLoanSchedule with product ID ${loanProduct.id}...`);

  try {
    const schedule = await fineractPost<{
      totalPrincipalExpected?: number;
      totalRepaymentExpected?: number;
      periods?: Array<{ period?: number }>;
    }>('/loans?command=calculateLoanSchedule', {
      productId: loanProduct.id,
      principal: 10_000_000,
      loanTermFrequency: 12,
      loanTermFrequencyType: 2, // MONTHS
      numberOfRepayments: 12,
      repaymentEvery: 1,
      repaymentFrequencyType: 2, // MONTHS
      interestRatePerPeriod: 1.5,
      interestRateFrequencyType: 2, // PER MONTH
      interestType: 0, // FLAT
      interestCalculationPeriodType: 1,
      amortizationType: 1, // EQUAL INSTALLMENTS
      transactionProcessingStrategyCode: 'mifos-standard-strategy',
      expectedDisbursementDate: formatFineractDate(
        new Date(Date.now() + 86400000),
      ),
      submittedOnDate: formatFineractDate(new Date()),
      locale: 'en',
      dateFormat: 'dd MMMM yyyy',
    });

    const periodCount =
      schedule.periods?.filter((p) => p.period && p.period > 0).length ?? 0;
    const totalRepayment = schedule.totalRepaymentExpected ?? 0;

    if (periodCount > 0 && totalRepayment > 0) {
      log(
        'PASS',
        `Schedule OK — ${periodCount} periods, total repayment: ${totalRepayment.toLocaleString()} VND`,
      );
      result.smokeTest = 'PASS';
    } else {
      log('FAIL', 'Schedule returned but has no periods or zero repayment');
      result.smokeTest = 'FAIL';
      result.errors.push('Smoke test: schedule empty or zero repayment');
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    log('FAIL', `Smoke test failed: ${msg}`);
    result.smokeTest = 'FAIL';
    result.errors.push(`Smoke test: ${msg}`);
  }
}

function formatFineractDate(date: Date): string {
  const months = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December',
  ];
  return `${String(date.getDate()).padStart(2, '0')} ${months[date.getMonth()]} ${date.getFullYear()}`;
}

// ============================================================
// Summary
// ============================================================

function printSummary(result: BootstrapResult): void {
  console.log('\n============================================================');
  console.log('  FINERACT PRODUCT BOOTSTRAP — SUMMARY');
  console.log('============================================================\n');

  console.log('  Savings Products:');
  if (result.savingsProducts.length === 0) {
    console.log('    (none)');
  }
  for (const sp of result.savingsProducts) {
    console.log(
      `    ${sp.action === 'CREATED' ? '✅' : sp.action === 'FOUND' ? '✓' : '⚠️'}  ${sp.name} [${sp.shortName}] — ID: ${sp.id} — ${sp.action}`,
    );
  }

  console.log('\n  Loan Products:');
  if (result.loanProducts.length === 0) {
    console.log('    (none)');
  }
  for (const lp of result.loanProducts) {
    console.log(
      `    ${lp.action === 'CREATED' ? '✅' : lp.action === 'FOUND' ? '✓' : '⚠️'}  ${lp.name} [${lp.shortName}] — ID: ${lp.id} — ${lp.action}`,
    );
  }

  console.log(`\n  Smoke Test (calculateLoanSchedule): ${result.smokeTest}`);

  if (result.errors.length > 0) {
    console.log('\n  Errors:');
    result.errors.forEach((e) => console.log(`    ❌ ${e}`));
  }

  const created =
    result.savingsProducts.filter((p) => p.action === 'CREATED').length +
    result.loanProducts.filter((p) => p.action === 'CREATED').length;
  const found =
    result.savingsProducts.filter((p) => p.action === 'FOUND').length +
    result.loanProducts.filter((p) => p.action === 'FOUND').length;
  const drift =
    result.savingsProducts.filter((p) => p.action === 'DRIFT').length +
    result.loanProducts.filter((p) => p.action === 'DRIFT').length;

  console.log(`\n  Total: ${created} created, ${found} existing, ${drift} drifted`);
  console.log('============================================================\n');
}

// ============================================================
// Main
// ============================================================

async function main(): Promise<void> {
  console.log('============================================================');
  console.log('  FINERACT PRODUCT BOOTSTRAP — Phase 04.5');
  console.log('============================================================\n');

  const result: BootstrapResult = {
    savingsProducts: [],
    loanProducts: [],
    smokeTest: 'SKIPPED',
    errors: [],
  };

  try {
    // 1. Validate environment
    validateEnvironment();

    // 2. Verify Fineract connectivity
    log('INFO', 'Verifying Fineract connection...');
    const officeId = await verifyConnection();
    log('PASS', `Connected to Fineract (default office ID: ${officeId})`);

    // 3. Ensure VND currency
    await ensureCurrencyActivated();

    // 4. Ensure Savings Products
    await ensureSavingsProducts(result);

    // 5. Ensure Loan Products
    await ensureLoanProducts(result);

    // 6. Smoke test
    await smokeTestLoanSchedule(result);

    // 7. Summary
    printSummary(result);

    // Exit code
    if (result.errors.length > 0) {
      process.exit(1);
    }
  } catch (error) {
    const msg = error instanceof Error ? error.message : String(error);
    log('ERROR', msg);
    result.errors.push(msg);
    printSummary(result);
    process.exit(1);
  }
}

main();
