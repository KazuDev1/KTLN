const assert = require('node:assert/strict');
const fs = require('node:fs');
const { spawnSync } = require('node:child_process');

function assertLocalDockerTargets() {
  const inspected = spawnSync('docker', ['inspect', 'fineract-dev-fineract-1'], { encoding: 'utf8' });
  assert.equal(inspected.status, 0, 'Safety guard: local Fineract Docker container unavailable');
  const container = JSON.parse(inspected.stdout)[0];
  assert.equal(container.Config.Labels['com.docker.compose.project'], 'fineract-dev', 'Safety guard: Fineract is not the local fineract-dev Compose service');
  const mongoContainer = spawnSync('docker', ['ps', '--filter', 'name=p2p-backend-mongo', '--format', '{{.Names}}'], { encoding: 'utf8' });
  assert.equal(mongoContainer.status, 0, 'Safety guard: cannot inspect local Docker services');
  assert(mongoContainer.stdout.split(/\r?\n/).includes('p2p-backend-mongo'), 'Safety guard: local project Mongo container unavailable');
}

function deleteExactLocalArrearsRow(core, { state, persist, reportPath }) {
  assert(Number.isSafeInteger(Number(core.id)) && /^[A-Za-z0-9._:-]{1,128}$/.test(core.externalId || ''), 'Unsafe SQL fallback target');
  const sql = query => {
    const result = spawnSync('docker', ['exec', '-i', 'mariadb', 'sh', '-c', 'exec mariadb -uroot --password="$MYSQL_ROOT_PASSWORD" --batch --skip-column-names'], {
      input: `USE fineract_default;\n${query}\n`, encoding: 'utf8',
    });
    if (result.status !== 0) throw new Error('Exact local Fineract arrears cleanup failed');
    return result.stdout.trim();
  };
  const row = sql(`SELECT a.* FROM m_loan_arrears_aging a JOIN m_loan l ON l.id=a.loan_id WHERE l.id=${Number(core.id)} AND l.external_id='${core.externalId}';`);
  assert(row, 'Expected exact local arrears row before provider FK fallback');
  const evidence = {
    database: 'fineract_default', table: 'm_loan_arrears_aging',
    columns: ['loan_id', 'principal_overdue_derived', 'interest_overdue_derived', 'fee_charges_overdue_derived', 'penalty_charges_overdue_derived', 'total_overdue_derived', 'overdue_since_date_derived'],
    loanId: Number(core.id), externalId: core.externalId, row: row.split('\t'),
  };
  console.log('EXACT_LOCAL_SQL_FALLBACK_ROW_BEFORE_DELETE ' + JSON.stringify(evidence));
  if (reportPath) {
    let report = {}; try { report = JSON.parse(fs.readFileSync(reportPath, 'utf8')); } catch {}
    report.rawFallbackRowsBeforeDelete ??= []; report.rawFallbackRowsBeforeDelete.push(evidence);
    fs.writeFileSync(reportPath, JSON.stringify(report, null, 2) + '\n');
  }
  (state.providerSqlFallbacks ??= []).push({ loanId: Number(core.id), externalId: core.externalId, table: 'm_loan_arrears_aging', backupRow: row, reason: 'Provider DELETE API foreign-key bug' });
  persist();
  sql(`DELETE a FROM m_loan_arrears_aging a JOIN m_loan l ON l.id=a.loan_id WHERE l.id=${Number(core.id)} AND l.external_id='${core.externalId}';`);
  return evidence;
}

async function deleteOwnedFineractLoan(core, { provider, fallbackDelete }) {
  assert(Number.isSafeInteger(Number(core.id)) && core.id > 0, 'Invalid owned Fineract loan id');
  for (const tx of [...(core.transactions || [])].reverse()) {
    if (!tx.manuallyReversed && tx.type?.repayment) {
      await provider(`/loans/${core.id}/transactions/${tx.id}`, 'POST', {
        transactionDate: new Date(Date.UTC(tx.date[0], tx.date[1] - 1, tx.date[2])).toISOString().slice(0, 10),
        transactionAmount: 0, dateFormat: 'yyyy-MM-dd', locale: 'en',
      });
    }
  }
  for (const charge of await provider(`/loans/${core.id}/charges`)) await provider(`/loans/${core.id}/charges/${charge.id}`, 'DELETE');
  let current = await provider(`/loans/${core.id}`);
  if (current.timeline?.actualDisbursementDate) await provider(`/loans/${core.id}?command=undodisbursal`, 'POST', {});
  current = await provider(`/loans/${core.id}`);
  if (current.status?.code === 'loanStatusType.approved') await provider(`/loans/${core.id}?command=undoapproval`, 'POST', {});
  try {
    await provider(`/loans/${core.id}`, 'DELETE');
  } catch (error) {
    if (!error.message.includes('m_loan_arrears_aging') || !fallbackDelete) throw error;
    await fallbackDelete(core);
    await provider(`/loans/${core.id}`, 'DELETE');
  }
}

module.exports = { assertLocalDockerTargets, deleteOwnedFineractLoan, deleteExactLocalArrearsRow };
