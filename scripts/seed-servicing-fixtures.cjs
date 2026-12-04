const { spawnSync } = require('node:child_process');
const { join } = require('node:path');

const [mode] = process.argv.slice(2);
const [, flag = '--dry-run', ...extra] = process.argv.slice(2);
if (!['--dry-run', '--apply'].includes(flag) || extra.length) {
  console.error('Use --dry-run or --apply.');
  process.exit(1);
}
const scripts = new Map([
  ['repayment', 'seed:demo-repayment'],
  ['reconciliation', 'seed:demo-reconciliation'],
  ['payoff', 'seed:demo-payoff'],
]);
const script = scripts.get(mode);

if (!script) {
  console.error('Usage: node seed-servicing-fixtures.cjs <repayment|reconciliation|payoff>');
  process.exit(1);
}

const result = spawnSync(
  'npm',
  ['run', script, '--', flag],
  {
    cwd: join(__dirname, '..', 'backend'),
    shell: process.platform === 'win32',
    stdio: 'inherit',
  },
);
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
