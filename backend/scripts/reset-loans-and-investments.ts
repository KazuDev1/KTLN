import 'dotenv/config';
import { createConnection } from 'mongoose';
import { execFileSync } from 'child_process';

const TARGET_COLLECTIONS = [
  // Hoạt động vay
  'loans',
  'loan_supporting_documents',

  // Hoạt động đầu tư
  'investments',
  'investor_acceptances',

  // Cấu hình & hoạt động đầu tư tự động (Auto-Invest)
  'auto_invest_configs',
  'auto_invest_config_versions',
  'auto_invest_executions',
  'auto_invest_budget_transactions',

  // Hợp đồng & thanh toán liên quan vay/đầu tư
  'contracts',
  'smart_ca_signing_transactions',
  'payments',
  'financial_movements',
] as const;

async function resetMongoDB() {
  console.info('\n[1/2] Đang dọn dẹp dữ liệu Vay, Đầu tư & Auto-Invest trên MongoDB...');
  const uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required');

  const connection = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();

  try {
    const database = connection.db;
    if (!database) throw new Error('Không thể kết nối đến database MongoDB');

    const existingCollections = new Set(
      (await database.listCollections({}, { nameOnly: true }).toArray()).map((c) => c.name),
    );

    let totalDeleted = 0;
    for (const colName of TARGET_COLLECTIONS) {
      if (!existingCollections.has(colName)) {
        console.info(`  - Collection ${colName}: không tồn tại (bỏ qua)`);
        continue;
      }
      const result = await database.collection(colName).deleteMany({});
      totalDeleted += result.deletedCount;
      console.info(`  ✓ Đã xoá ${result.deletedCount} bản ghi từ collection: ${colName}`);
    }

    // Reset thống kê người vay (borrower_profiles)
    if (existingCollections.has('borrower_profiles')) {
      const updateBorrowers = await database.collection('borrower_profiles').updateMany(
        {},
        {
          $set: {
            activeLoans: 0,
            totalBorrowed: '0',
            delinquentLoans: 0,
            totalRepaid: '0',
          },
        },
      );
      console.info(`  ✓ Đã reset thống kê của ${updateBorrowers.modifiedCount} hồ sơ Người vay (borrower_profiles)`);
    }

    // Reset thống kê nhà đầu tư (investor_profiles)
    if (existingCollections.has('investor_profiles')) {
      const updateInvestors = await database.collection('investor_profiles').updateMany(
        {},
        {
          $set: {
            totalInvested: '0',
            activeInvestments: 0,
            totalEarned: '0',
            portfolioYield: 0,
          },
        },
      );
      console.info(`  ✓ Đã reset thống kê của ${updateInvestors.modifiedCount} hồ sơ Nhà đầu tư (investor_profiles)`);
    }

    console.info(`=> Hoàn tất dọn dẹp MongoDB. Tổng số bản ghi đã xóa: ${totalDeleted}`);
  } finally {
    await connection.close();
  }
}

function resetFineractMariaDB(password: string) {
  console.info('\n[2/2] Đang dọn dẹp dữ liệu khoản vay trên Fineract (MariaDB)...');
  const database = 'fineract_default';

  const tablesToTruncate = [
    'm_loan_transaction_relation',
    'm_loan_transaction_repayment_schedule_mapping',
    'm_loan_repayment_schedule',
    'm_loan_repayment_schedule_history',
    'm_loan_charge_paid_by',
    'm_loan_installment_charge',
    'm_loan_installment_delinquency_tag',
    'm_loan_charge',
    'm_loan_overdue_installment_charge',
    'm_loan_disbursement_detail',
    'm_loan_term_variations',
    'm_loan_collateral',
    'm_loan_officer_assignment_history',
    'm_loan_status_change_history',
    'm_loan_topup',
    'm_loan_reschedule_request_term_variations_mapping',
    'm_loan_reschedule_request',
    'm_loan_arrears_aging',
    'm_loan_approved_amount_history',
    'm_loan_account_locks',
    'm_loan_transaction',
    'm_loan',
  ];

  try {
    // Tắt kiểm tra khóa ngoại để truncate an toàn các bảng loan
    const disableFkSql = 'SET FOREIGN_KEY_CHECKS=0;';
    const enableFkSql = 'SET FOREIGN_KEY_CHECKS=1;';
    const truncateSql = tablesToTruncate.map((tbl) => `DELETE FROM ${tbl};`).join(' ');

    const fullSql = `${disableFkSql} ${truncateSql} ${enableFkSql}`;

    execFileSync(
      'docker',
      [
        'exec',
        '--env',
        'MYSQL_PWD',
        'mariadb',
        'mariadb',
        '-u',
        'root',
        database,
        '-e',
        fullSql,
      ],
      {
        stdio: 'pipe',
        env: { ...process.env, MYSQL_PWD: password },
      },
    );
    console.info(`  ✓ Đã xóa sạch dữ liệu trong các bảng vay (${tablesToTruncate.length} bảng) của Fineract.`);
    console.info('=> Hoàn tất dọn dẹp Fineract.');
  } catch (error: any) {
    console.warn('  ! Không thể kết nối hoặc dọn dẹp trực tiếp container mariadb:', error.message || error);
    console.info('  (Lưu ý: Nếu bạn đang dùng mock FINERACT_PROVIDER=development thì Fineract DB không bị ảnh hưởng).');
  }
}

async function main() {
  if (process.env.NODE_ENV === 'production') {
    throw new Error('Loan and investment reset is disabled in production');
  }
  if (process.env.CONFIRM_LOAN_INVESTMENT_RESET !== 'YES') {
    throw new Error(
      'Set CONFIRM_LOAN_INVESTMENT_RESET=YES to confirm this destructive reset',
    );
  }
  const fineractPassword = process.env.FINERACT_MARIADB_ROOT_PASSWORD;
  if (!fineractPassword) {
    throw new Error('FINERACT_MARIADB_ROOT_PASSWORD is required');
  }

  console.info('========================================================');
  console.info('BẮT ĐẦU RESET DỮ LIỆU: VAY, ĐẦU TƯ & AUTO-INVEST');
  console.info('(Giữ nguyên tài khoản User, thông tin eKYC và số dư ví)');
  console.info('========================================================');

  await resetMongoDB();
  resetFineractMariaDB(fineractPassword);

  console.info('\n========================================================');
  console.info('✅ ĐÃ HOÀN TẤT RESET DỮ LIỆU THÀNH CÔNG!');
  console.info('========================================================\n');
}

main().catch((err) => {
  console.error('Lỗi khi thực hiện reset:', err);
  process.exit(1);
});
