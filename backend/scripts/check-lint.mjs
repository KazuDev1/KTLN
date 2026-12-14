import { ESLint } from 'eslint';
import { readFileSync } from 'node:fs';
import { relative, sep } from 'node:path';

// Files and rules not listed in the existing backlog have a zero limit.
const limits = JSON.parse(readFileSync(new URL('./lint-backlog.json', import.meta.url), 'utf8'));
const eslint = new ESLint({fix:false});
const results = await eslint.lintFiles(['src/**/*.ts']);
let errors=0, warnings=0;
for (const result of results) {
  const file = relative(process.cwd(),result.filePath).split(sep).join('/');
  errors+=result.errorCount;
  warnings+=result.warningCount;
  const counts=new Map();
  for(const message of result.messages) {
    const rule=message.ruleId;
    const count=(counts.get(rule)??0)+1;
    counts.set(rule,count);
    if(!rule || message.fatal || count > (limits[file]?.[rule]??0)) {
      console.error(file+':'+message.line+':'+message.column,rule,message.message);
      process.exitCode=1;
    }
  }
}
console.log('ESLint checked',results.length,'files. Total errors:',errors,'warnings:',warnings);
