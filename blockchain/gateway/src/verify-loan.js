'use strict';

const { getContract, close } = require('./connect');
const { loan, documentHash } = require('./loan-fixture');
(async () => { const c = await getContract(); try { const result = JSON.parse(Buffer.from(await c.contract.evaluateTransaction('VerifyLoanHash', loan.loanId, documentHash())).toString()); if (!result.matches) throw new Error('Document hash did not verify'); console.log(JSON.stringify(result, null, 2)); } finally { await close(c); } })().catch((error) => { console.error(error); process.exitCode = 1; });
