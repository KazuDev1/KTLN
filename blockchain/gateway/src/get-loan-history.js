'use strict';

const { getContract, close } = require('./connect');
const { loan } = require('./loan-fixture');
(async () => { const c = await getContract(); try { console.log(Buffer.from(await c.contract.evaluateTransaction('GetLoanHistory', loan.loanId)).toString()); } finally { await close(c); } })().catch((error) => { console.error(error); process.exitCode = 1; });
