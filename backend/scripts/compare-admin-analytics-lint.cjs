// Read-only comparison: never checks out or rewrites baseline source.
const { ESLint } = require('eslint');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const files = ['src/app.module.ts', 'src/modules/staff/staff.module.ts', 'src/modules/auto-invest/auto-invest-worker.service.ts', 'src/modules/loan/credit-scoring-recovery.service.ts', 'src/modules/loan/dto/staff-loan-review.dto.ts', 'src/modules/loan/funding-lifecycle.service.ts', 'src/modules/loan/loan-servicing-sync.service.ts', 'src/modules/loan/loan.service.ts'];
(async () => {
  const eslint = new ESLint();
  const results = [];
  for (const file of files) {
    const baseline = execFileSync('git', ['show', `HEAD:backend/${file}`], { encoding: 'utf8', maxBuffer: 10_000_000 });
    const [before] = await eslint.lintText(baseline, { filePath: path.resolve(file) });
    const [after] = await eslint.lintFiles(file);
    const diff = execFileSync('git', ['diff', '--no-ext-diff', '--unified=0', '--', file], { encoding: 'utf8' });
    const added = new Set();
    for (const match of diff.matchAll(/^@@ .* \+(\d+)(?:,(\d+))? @@/gm)) {
      const start = Number(match[1]); const count = match[2] === undefined ? 1 : Number(match[2]);
      for (let line = start; line < start + count; line++) added.add(line);
    }
    results.push({ file, baselineErrors: before.errorCount, currentErrors: after.errorCount, baselineWarnings: before.warningCount, currentWarnings: after.warningCount, messagesOnChangedLines: after.messages.filter(message => added.has(message.line)) });
  }
  fs.writeFileSync('../docs/admin-analytics/lint-baseline-comparison.json', JSON.stringify(results, null, 2));
  console.log(JSON.stringify(results.map(({ messagesOnChangedLines, ...row }) => ({ ...row, changedLineMessages: messagesOnChangedLines.length })), null, 2));
})().catch(() => { console.error('Lint comparison failed'); process.exitCode = 1; });
