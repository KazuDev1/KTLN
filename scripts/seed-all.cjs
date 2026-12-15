const { spawn } = require('node:child_process');
const { readFileSync } = require('node:fs');
const { join } = require('node:path');

const [flag = '--dry-run', ...extra] = process.argv.slice(2);
if (!['--dry-run', '--apply'].includes(flag) || extra.length) {
  console.error('Usage: node scripts/seed-all.cjs [--dry-run|--apply]');
  process.exit(1);
}

// The customer seed generates its own eKYC images and uploads them to storage.
const steps = [
  ['seed-32-customers.cjs'],
  ['seed-borrower-applications.cjs', '--apply'],
  ['seed-investor-funding.cjs', '--apply'],
  ['seed-final-agreements.cjs', '--apply'],
  ['seed-servicing-fixtures.cjs', 'repayment', '--apply'],
  ['seed-servicing-fixtures.cjs', 'reconciliation', '--apply'],
  ['seed-servicing-fixtures.cjs', 'payoff', '--apply'],
  ['seed-production-history.cjs', '--apply'],
  ['seed-turnstile.cjs'],
];

if (flag === '--dry-run') {
  for (const step of steps) console.log('> node scripts/' + step.join(' '));
  process.exit(0);
}

const backendDir = join(__dirname, '..', 'backend');
const dotenv = require(join(backendDir, 'node_modules', 'dotenv'));
const config = dotenv.parse(readFileSync(join(backendDir, '.env')));
const { NODE_ENV = 'development', MONGODB_URI, MONGODB_DB_NAME = 'p2p_lending' } = config;
const localMongo = /^mongodb:\/\/(?:[^/@]+@)?(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?]|$)/i;
if (NODE_ENV !== 'development' || !localMongo.test(MONGODB_URI ?? '') || !/^[a-z0-9_]+$/i.test(MONGODB_DB_NAME)) {
  console.error('Configure a local development database in backend/.env.');
  process.exit(1);
}
dotenv.populate(process.env, config);
// Use the backend's configured database even if this shell still has an old seed target.
Object.assign(process.env, { NODE_ENV, MONGODB_URI, MONGODB_DB_NAME });
console.log(`Seeding local database: ${MONGODB_DB_NAME}`);
if (process.env.BLOCKCHAIN_ENABLED === 'true' &&
    (!process.env.BLOCKCHAIN_GATEWAY_URL || (process.env.BLOCKCHAIN_GATEWAY_AUTH_TOKEN ?? '').length < 32)) {
  console.error('Set BLOCKCHAIN_GATEWAY_URL and BLOCKCHAIN_GATEWAY_AUTH_TOKEN before running the Fabric seed.');
  process.exit(1);
}

function renderBar(done, total, width = 24) {
  const safeTotal = Math.max(1, total);
  const ratio = Math.min(1, Math.max(0, done / safeTotal));
  const filled = Math.round(ratio * width);
  const pct = String(Math.round(ratio * 100)).padStart(3, ' ');
  return `[${'█'.repeat(filled)}${'░'.repeat(width - filled)}] ${pct}%`;
}

function formatClock(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const exactSec = (ms / 1000).toFixed(1);
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s (${exactSec}s)`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s (${exactSec}s)`;
}

function setTerminalTitle(title) {
  if (process.stdout.isTTY) {
    process.stdout.write(`\x1b]0;${title}\x07`);
  }
}

function runStepAsync(script, args, env, onOutputChunk) {
  return new Promise((resolve) => {
    const usePipe = Boolean(process.stdout.isTTY);
    const child = spawn(process.execPath, [join(__dirname, script), ...args], {
      cwd: join(__dirname, '..'),
      stdio: usePipe ? ['inherit', 'pipe', 'pipe'] : 'inherit',
      env,
    });
    if (usePipe && child.stdout && child.stderr) {
      child.stdout.on('data', (chunk) => onOutputChunk?.(process.stdout, chunk));
      child.stderr.on('data', (chunk) => onOutputChunk?.(process.stderr, chunk));
    }
    child.on('error', (error) => {
      resolve({ status: 1, errorMessage: error?.message ?? String(error) });
    });
    child.on('close', (code, signal) => {
      resolve({
        status: code ?? 1,
        errorMessage: signal ? String(signal) : String(code ?? 1),
      });
    });
  });
}

async function run() {
  const startedAt = Number(process.env.SEED_ALL_STARTED_AT) || Date.now();
  const childEnv = {
    ...process.env,
    SEED_ALL_STARTED_AT: String(startedAt),
    FORCE_PROGRESS_TTY: process.stdout.isTTY ? '1' : '0',
  };
  const aiBaseUrl = (process.env.CREDIT_SCORING_API_URL || 'http://127.0.0.1:8001').replace(/\/+$/, '');
  const aiReadyUrl = `${aiBaseUrl}/ready`;
  try {
    const res = await fetch(aiReadyUrl, { signal: AbortSignal.timeout(3000) });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    if (!body?.ready) throw new Error('Model is not ready');
  } catch (error) {
    console.error(
      `Credit Scoring AI (credit_scoring_api) is unreachable or not ready at ${aiReadyUrl} (${error?.message ?? error}). Start credit_scoring_api first (e.g. ".\\start-kltn.bat 2" or "uvicorn src.main:app --host 127.0.0.1 --port 8001") before running seed-all.`,
    );
    process.exit(1);
  }

  if (process.env.BLOCKCHAIN_ENABLED === 'true') {
    const healthUrl = `${process.env.BLOCKCHAIN_GATEWAY_URL.replace(/\/+$/, '')}/health`;
    try {
      const res = await fetch(healthUrl, { signal: AbortSignal.timeout(3000) });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
    } catch (error) {
      console.error(`Blockchain Gateway is unreachable at ${healthUrl} (${error?.message ?? error}). Start blockchain/gateway (npm run serve) before running seed-all.`);
      process.exit(1);
    }
  }

  for (let idx = 0; idx < steps.length; idx += 1) {
    const [script, ...args] = steps[idx];
    const stepStart = Date.now();
    console.log(`\n[${idx + 1}/${steps.length}] ${renderBar(idx, steps.length)} Running: ${script} ${args.join(' ')} | Elapsed: ${formatClock(Date.now() - startedAt)}`);
    let footerActive = false;
    let atLineStart = true;
    const clearFooter = () => {
      if (process.stdout.isTTY && footerActive) {
        process.stdout.write('\r\x1b[2K');
        footerActive = false;
      }
    };
    const drawFooter = () => {
      if (process.stdout.isTTY && atLineStart) {
        const line = `  [TIME] Total Elapsed: ${formatClock(Date.now() - startedAt)} | [${idx + 1}/${steps.length}] ${renderBar(idx, steps.length, 16)} ${script}`;
        process.stdout.write(`\r\x1b[2K${line}`);
        footerActive = true;
      }
    };
    const updateStatus = () => {
      setTerminalTitle(`Seed DB [${idx + 1}/${steps.length}] ${script} | Elapsed ${formatClock(Date.now() - startedAt)}`);
      drawFooter();
    };
    const onOutputChunk = (stream, chunk) => {
      const text = Buffer.isBuffer(chunk) ? chunk.toString('utf8') : String(chunk);
      clearFooter();
      stream.write(chunk);
      atLineStart = text.endsWith('\n');
      if (atLineStart) {
        drawFooter();
      }
    };
    updateStatus();
    const timer = process.stdout.isTTY ? setInterval(updateStatus, 1000) : null;
    let result;
    try {
      result = await runStepAsync(script, args, childEnv, onOutputChunk);
    } finally {
      if (timer) clearInterval(timer);
      clearFooter();
      if (process.stdout.isTTY && !atLineStart) {
        process.stdout.write('\n');
      }
    }
    if (result.status !== 0) {
      const failedElapsed = Date.now() - startedAt;
      setTerminalTitle(`Seed DB FAILED [${script}] | Elapsed ${formatClock(failedElapsed)}`);
      console.error(`Seed stopped at ${script}: ${result.errorMessage} | Elapsed: ${formatDuration(failedElapsed)}`);
      process.exit(result.status ?? 1);
    }
    const elapsedSec = ((Date.now() - stepStart) / 1000).toFixed(1);
    console.log(`[${idx + 1}/${steps.length}] ${renderBar(idx + 1, steps.length)} Finished ${script} in ${elapsedSec}s | Elapsed: ${formatClock(Date.now() - startedAt)}`);
  }

  const totalMs = Date.now() - startedAt;
  setTerminalTitle(`KLTN Seed Done | Total ${formatClock(totalMs)}`);
  console.log(`\n${renderBar(steps.length, steps.length)} Demo seed completed in ${formatDuration(totalMs)}.`);
}

void run();
