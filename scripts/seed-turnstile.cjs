const { join } = require('node:path');

const backendDir = join(__dirname, '..', 'backend');
process.chdir(backendDir);
require(join(backendDir, 'node_modules/ts-node/register'));
require(join(backendDir, 'node_modules/tsconfig-paths/register'));
require(join(backendDir, 'scripts/seed-turnstile.ts'));
