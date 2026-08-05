'use strict';

const { getContract, close } = require('./connect');
const { loan, documentHash, nowIso } = require('./loan-fixture');

(async () => {
  const connection = await getContract();
  try {
    const proposal = connection.contract.newProposal('CreateLoan', { arguments: [loan.loanId, loan.borrowerRef, loan.principalAmount, loan.currency, String(loan.termMonths), loan.annualInterestRate, loan.purposeCode, loan.riskTier, String(loan.creditScore), documentHash(), nowIso()], endorsingOrganizations: ['PlatformOrgMSP', 'AuditorOrgMSP'] });
    const endorsement = await proposal.endorse();
    const result = endorsement.getResult();
    const commit = await endorsement.submit();
    const status = await commit.getStatus();
    if (!status.successful) throw new Error(`Commit failed: ${status.code}`);
    console.log(JSON.stringify({ transactionId: proposal.getTransactionId(), status: status.code, blockNumber: String(status.blockNumber), loan: JSON.parse(Buffer.from(result).toString()) }, null, 2));
  } finally { await close(connection); }
})().catch((error) => { console.error(error); process.exitCode = 1; });
