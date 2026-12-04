const { spawnSync } = require('node:child_process');
const { join } = require('node:path');
const [flag = '--dry-run', ...extra] = process.argv.slice(2);
if (!['--dry-run', '--apply'].includes(flag) || extra.length) {
  console.error('Use --dry-run or --apply.');
  process.exit(1);
}

const result = spawnSync(
  'npm',
  ['run', 'seed:demo-borrower-applications', '--', flag],
  {
    cwd: join(__dirname, '..', 'backend'),
    shell: process.platform === 'win32',
    stdio: 'inherit',
  },
);
if (result.error) console.error(result.error.message);
process.exitCode = result.status ?? 1;
