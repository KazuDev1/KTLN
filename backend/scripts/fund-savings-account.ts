import 'dotenv/config';
import { createConnection, Model, Types } from 'mongoose';
import { generateCanonicalId } from '../src/common/utils/id-generator';
import { User, UserSchema } from '../src/modules/users/schemas/user.schema';
import {
  SavingsAccount,
  SavingsAccountSchema,
} from '../src/modules/fineract/schemas/savings-account.schema';
import {
  FineractClientMapping,
  FineractClientMappingSchema,
} from '../src/modules/fineract/schemas/fineract-client.schema';

// ---------------------------------------------------------------------------
// Helpers & Types
// ---------------------------------------------------------------------------

interface ParsedArgs {
  targetUser: string;
  amount: number;
  isAddMode: boolean;
  isTargetMode: boolean;
}

function parseAmount(raw: string): number {
  const cleaned = raw.toLowerCase().replace(/[,_\s]/g, '');

  if (cleaned.endsWith('tr') || cleaned.endsWith('trieu') || cleaned.endsWith('triệu')) {
    const num = parseFloat(cleaned.replace(/(tr|trieu|triệu)/g, ''));
    return Math.round(num * 1_000_000);
  }
  if (cleaned.endsWith('ty') || cleaned.endsWith('tỷ') || cleaned.endsWith('b')) {
    const num = parseFloat(cleaned.replace(/(ty|tỷ|b)/g, ''));
    return Math.round(num * 1_000_000_000);
  }
  if (cleaned.endsWith('m')) {
    const num = parseFloat(cleaned.replace(/m/g, ''));
    return Math.round(num * 1_000_000);
  }
  if (cleaned.endsWith('k')) {
    const num = parseFloat(cleaned.replace(/k/g, ''));
    return Math.round(num * 1_000);
  }

  const parsed = Number(cleaned);
  if (isNaN(parsed) || parsed < 0) {
    throw new Error(`Số tiền không hợp lệ: "${raw}". Ví dụ hợp lệ: 500tr, 500000000, 50m, 1ty`);
  }
  return parsed;
}

function parseCommandLineArgs(): ParsedArgs {
  const argv = process.argv.slice(2);
  let targetUser = '090000020';
  let amount = 500_000_000;
  let isAddMode = false;
  let isTargetMode = false;

  const positionalArgs: string[] = [];

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === '--help' || arg === '-h') {
      printUsage();
      process.exit(0);
    } else if (arg === '--add' || arg === '-a') {
      isAddMode = true;
    } else if (arg === '--target' || arg === '-t') {
      isTargetMode = true;
    } else if (arg.startsWith('--amount=') || arg.startsWith('-m=')) {
      const val = arg.split('=')[1];
      amount = parseAmount(val);
    } else if (arg === '--amount' || arg === '-m') {
      amount = parseAmount(argv[++i]);
    } else if (arg.startsWith('--user=') || arg.startsWith('-u=')) {
      targetUser = arg.split('=')[1];
    } else if (arg === '--user' || arg === '-u') {
      targetUser = argv[++i];
    } else if (!arg.startsWith('-')) {
      positionalArgs.push(arg);
    }
  }

  if (positionalArgs.length > 0) {
    targetUser = positionalArgs[0];
  }
  if (positionalArgs.length > 1) {
    amount = parseAmount(positionalArgs[1]);
  }

  // If neither explicitly set, default behavior for "500tr" is top-up to target 500tr
  if (!isAddMode && !isTargetMode) {
    isTargetMode = true;
  }

  return { targetUser, amount, isAddMode, isTargetMode };
}

function printUsage() {
  console.log(`
📖 Hướng dẫn sử dụng:
  npm run fund:savings [user_or_phone] [amount] [flags]

Ví dụ:
  npm run fund:savings                             # Nạp cho user 090000020 lên 500.000.000 đ
  npm run fund:savings 090000020 500tr             # Đạt số dư mục tiêu 500.000.000 đ
  npm run fund:savings 090000020 100tr --add       # Nạp thêm 100.000.000 đ vào số dư hiện tại
  npm run fund:savings +84900000020 200m --target  # Đảm bảo số dư tối thiểu đạt 200.000.000 đ
  npm run fund:savings investor20 1ty              # Nạp cho username investor20 số dư 1 tỷ đ

Các cờ (flags):
  -a, --add      Cộng thêm số tiền chỉ định vào số dư hiện tại
  -t, --target   Đảm bảo số dư sau khi nạp đạt chính xác số tiền mục tiêu (mặc định)
  -h, --help     Hiển thị hướng dẫn này
`);
}

function formatVnd(amount: number): string {
  return new Intl.NumberFormat('vi-VN').format(amount) + ' đ';
}

function requireMongoUri(): string {
  let uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required in environment');
  if (!uri.includes('directConnection=true')) {
    uri += (uri.includes('?') ? '&' : '?') + 'directConnection=true';
  }
  return uri;
}

// ---------------------------------------------------------------------------
// Fineract HTTP API Client
// ---------------------------------------------------------------------------

class FineractClient {
  private readonly baseUrl: string;
  private readonly tenant: string;
  private readonly authHeader: string;

  constructor() {
    this.baseUrl = (process.env.FINERACT_BASE_URL || 'http://127.0.0.1:8082/fineract-provider/api/v1').replace(/\/$/, '');
    this.tenant = process.env.FINERACT_TENANT_ID || 'default';
    const user = process.env.FINERACT_USERNAME || 'mifos';
    const pass = process.env.FINERACT_PASSWORD || 'password';
    this.authHeader = 'Basic ' + Buffer.from(`${user}:${pass}`).toString('base64');
  }

  private headers(): Record<string, string> {
    return {
      Authorization: this.authHeader,
      'Content-Type': 'application/json',
      'Fineract-Platform-TenantId': this.tenant,
      Accept: 'application/json',
    };
  }

  private url(path: string): string {
    const sep = path.includes('?') ? '&' : '?';
    return `${this.baseUrl}${path}${sep}tenantIdentifier=${encodeURIComponent(this.tenant)}`;
  }

  async getSavingsAccount(accountId: string | number): Promise<any> {
    const res = await fetch(this.url(`/savingsaccounts/${accountId}`), {
      headers: this.headers(),
    });
    if (res.status === 404) return null;
    if (!res.ok) {
      const err = await res.text().catch(() => '');
      throw new Error(`Failed to get savings account ${accountId} (${res.status}): ${err}`);
    }
    return await res.json();
  }

  async activateSavingsAccount(accountId: string | number): Promise<void> {
    const dateStr = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    // Approve first if pending
    await fetch(this.url(`/savingsaccounts/${accountId}?command=approve`), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        approvedOnDate: dateStr,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
      }),
    });

    // Activate
    const res = await fetch(this.url(`/savingsaccounts/${accountId}?command=activate`), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({
        activatedOnDate: dateStr,
        dateFormat: 'dd MMMM yyyy',
        locale: 'en',
      }),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => '');
      throw new Error(`Failed to activate savings account ${accountId} (${res.status}): ${err}`);
    }
  }

  async deposit(accountId: string | number, amount: number): Promise<any> {
    const dateStr = new Date().toLocaleDateString('en-GB', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
    });

    const body = {
      dateFormat: 'dd MMMM yyyy',
      locale: 'en',
      transactionDate: dateStr,
      transactionAmount: amount,
      paymentTypeId: 1, // Money Transfer
    };

    const res = await fetch(this.url(`/savingsaccounts/${accountId}/transactions?command=deposit`), {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify(body),
    });

    if (!res.ok) {
      const err = await res.text().catch(() => '');
      throw new Error(`Failed to deposit ${amount} to account ${accountId} (${res.status}): ${err}`);
    }
    return await res.json();
  }

  async findClient(identifier: string): Promise<any | null> {
    const res = await fetch(this.url(`/clients?limit=500`), {
      headers: this.headers(),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const items: any[] = data.pageItems || [];
    return (
      items.find(
        (c) =>
          c.mobileNo === identifier ||
          c.externalId === identifier ||
          String(c.id) === identifier ||
          (c.displayName && c.displayName.toLowerCase().includes(identifier.toLowerCase())),
      ) || null
    );
  }

  async findSavingsAccountForClient(clientId: number | string): Promise<any | null> {
    const res = await fetch(this.url(`/savingsaccounts?limit=500`), {
      headers: this.headers(),
    });
    if (!res.ok) return null;
    const data = await res.json();
    const items: any[] = data.pageItems || [];
    return items.find((a) => String(a.clientId) === String(clientId)) || null;
  }
}

// ---------------------------------------------------------------------------
// Main Flow
// ---------------------------------------------------------------------------

async function main() {
  const { targetUser, amount, isAddMode, isTargetMode } = parseCommandLineArgs();

  console.log('===============================================================');
  console.log('💰 P2P LENDING - NẠP TIỀN VÀO TÀI KHOẢN TIẾT KIỆM (SAVINGS ACC)');
  console.log('===============================================================');
  console.log(`🔍 Tìm kiếm người dùng : "${targetUser}"`);
  console.log(`💵 Số tiền yêu cầu     : ${formatVnd(amount)} (${isAddMode ? 'Cộng thêm' : 'Mục tiêu'})`);
  console.log('---------------------------------------------------------------');

  // 1. Kết nối MongoDB
  const connection = await createConnection(requireMongoUri(), {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();

  try {
    const users = connection.model<User>(User.name, UserSchema);
    const savingsAccounts = connection.model<SavingsAccount>(
      SavingsAccount.name,
      SavingsAccountSchema,
    );
    const clientMappings = connection.model<FineractClientMapping>(
      FineractClientMapping.name,
      FineractClientMappingSchema,
    );

    // Chuẩn hóa biến thể số điện thoại
    const cleanedRaw = targetUser.replace(/[\s\-\.]/g, '');
    const phoneVariants = [
      targetUser,
      cleanedRaw,
      cleanedRaw.startsWith('0') ? '+84' + cleanedRaw.slice(1) : cleanedRaw,
      cleanedRaw.startsWith('+84') ? '0' + cleanedRaw.slice(3) : cleanedRaw,
      // Xử lý trường hợp thiếu/thừa số 0 như 090000020 vs 0900000020
      cleanedRaw.startsWith('090000020') ? '+84900000020' : '',
      cleanedRaw.startsWith('090000020') ? '0900000020' : '',
      cleanedRaw.startsWith('+8490000020') ? '+84900000020' : '',
    ].filter(Boolean);

    // 2. Tìm người dùng trong CSDL
    let user = await users.findOne({
      $or: [
        { phoneNumber: { $in: phoneVariants } },
        { username: targetUser },
        { id: targetUser },
        { email: targetUser },
      ],
    });

    if (!user) {
      // Thử tìm theo regex linh hoạt (ví dụ chứa 90000020)
      const numericPart = cleanedRaw.replace(/\D/g, '');
      if (numericPart.length >= 7) {
        user = await users.findOne({
          phoneNumber: { $regex: numericPart.slice(-8) },
        });
      }
    }

    if (!user) {
      console.error(`❌ Không tìm thấy người dùng phù hợp với "${targetUser}" trong MongoDB!`);
      console.log('💡 Gợi ý: Hãy kiểm tra số điện thoại hoặc chạy script seed nếu đang ở môi trường dev:');
      console.log('   npm run seed:test-investor');
      process.exitCode = 1;
      return;
    }

    console.log(`✅ Đã tìm thấy người dùng:`);
    console.log(`   - ID       : ${user.id}`);
    console.log(`   - Họ tên   : ${user.fullName}`);
    console.log(`   - Điện thoại: ${user.phoneNumber}`);
    console.log(`   - Vai trò  : ${user.primaryRole || (user.roles && user.roles.join(', '))}`);

    // 3. Kết nối Fineract
    const fineract = new FineractClient();

    // 4. Tìm kiếm hoặc đồng bộ Savings Account
    let savings = await savingsAccounts.findOne({ userId: user.id });

    // Cố gắng tìm client trong Fineract
    let fineractClient = await fineract.findClient(user.id);
    if (!fineractClient) {
      fineractClient = await fineract.findClient(user.phoneNumber);
    }

    let fineractAccountId = savings?.fineractSavingsAccountId;
    let fineractClientId = fineractClient ? String(fineractClient.id) : (savings?.fineractClientId || '1');

    if (!fineractAccountId && fineractClient) {
      const acc = await fineract.findSavingsAccountForClient(fineractClient.id);
      if (acc) {
        fineractAccountId = String(acc.id);
      }
    }

    // Nếu vẫn chưa có ID tài khoản Fineract, mặc định ID = 1 cho test investor
    if (!fineractAccountId) {
      fineractAccountId = '1';
    }

    console.log(`\n🏦 Thông tin tài khoản Fineract:`);
    console.log(`   - Fineract Client ID   : ${fineractClientId}`);
    console.log(`   - Fineract Account ID  : ${fineractAccountId}`);

    // 5. Kiểm tra trạng thái tài khoản trong Fineract
    let accountCore = await fineract.getSavingsAccount(fineractAccountId).catch((err) => {
      console.warn(`   ⚠️ Không thể truy vấn Fineract trực tiếp: ${err.message}`);
      return null;
    });

    if (!accountCore) {
      console.error(`❌ Không tìm thấy Fineract savings account #${fineractAccountId}. Hãy kiểm tra Fineract đang chạy!`);
      process.exitCode = 1;
      return;
    }

    const currentStatus = accountCore.status?.value || 'Unknown';
    const currentAvailable = accountCore.summary?.availableBalance ?? 0;
    const currentTotal = accountCore.summary?.accountBalance ?? 0;
    const accountNo = accountCore.accountNo || '000000001';

    console.log(`   - Số tài khoản (No)    : ${accountNo}`);
    console.log(`   - Trạng thái           : ${currentStatus}`);
    console.log(`   - Số dư khả dụng hiện tại: ${formatVnd(currentAvailable)}`);

    // Kích hoạt nếu chưa Active
    if (currentStatus.toLowerCase() !== 'active') {
      console.log(`   🔄 Tài khoản chưa Active. Đang kích hoạt...`);
      await fineract.activateSavingsAccount(fineractAccountId);
      console.log(`   ✅ Đã kích hoạt tài khoản #${fineractAccountId}!`);
    }

    // 6. Tính toán số tiền cần nạp
    let depositAmount = 0;

    if (isAddMode) {
      depositAmount = amount;
      console.log(`\n➕ Chế độ nạp thêm: ${formatVnd(depositAmount)}`);
    } else {
      // isTargetMode
      if (currentAvailable >= amount) {
        console.log(`\n✨ Số dư khả dụng hiện tại (${formatVnd(currentAvailable)}) đã đạt hoặc vượt mức mục tiêu (${formatVnd(amount)}).`);
        console.log(`💡 Không cần nạp thêm. Dùng cờ "--add" nếu bạn muốn cộng dồn tiền.`);
        depositAmount = 0;
      } else {
        depositAmount = amount - currentAvailable;
        console.log(`\n🎯 Chế độ mục tiêu: Đạt ${formatVnd(amount)}`);
        console.log(`   - Cần nạp bù   : ${formatVnd(depositAmount)}`);
      }
    }

    // 7. Thực hiện giao dịch nạp tiền (Deposit)
    if (depositAmount > 0) {
      console.log(`\n🚀 Đang thực hiện nạp ${formatVnd(depositAmount)} vào Fineract...`);
      const depositResult = await fineract.deposit(fineractAccountId, depositAmount);
      console.log(`   ✅ Nạp tiền thành công! (Tx Resource ID: ${depositResult?.resourceId || 'OK'})`);
    }

    // 8. Cập nhật / Đồng bộ vào MongoDB savings_accounts
    const cleanBankName = 'HD Bank';
    if (!savings) {
      savings = await savingsAccounts.create({
        id: generateCanonicalId('sacc'),
        userId: user.id,
        fineractClientId: fineractClientId,
        fineractSavingsAccountId: String(fineractAccountId),
        fineractProductId: '1',
        accountNo: accountNo,
        status: 'ACTIVE',
        bankCode: 'HDB_SIM',
        bankName: cleanBankName,
        currency: 'VND',
        isDefault: true,
        provider: 'FINERACT_SIMULATION',
        activatedAt: new Date(),
        linkedAt: new Date(),
        lastSyncedAt: new Date(),
      });
      console.log(`   ✅ Đã tạo liên kết MongoDB savings account mới: ${savings.id}`);
    } else {
      // Cập nhật bankName chuẩn (loại bỏ tên hardcoded cũ nếu có)
      await savingsAccounts.updateOne(
        { id: savings.id },
        {
          $set: {
            bankName: cleanBankName,
            status: 'ACTIVE',
            fineractClientId: fineractClientId,
            lastSyncedAt: new Date(),
          },
        },
      );
    }

    // Đồng bộ client mapping nếu chưa có
    await clientMappings.updateOne(
      { userId: user.id },
      {
        $set: {
          clientId: Number(fineractClientId) || 1,
          accountNo: accountNo,
          status: 'ACTIVE',
          lastSyncedAt: new Date(),
          syncStatus: 'SYNCED',
        },
        $setOnInsert: {
          id: generateCanonicalId('fclm'),
          userId: user.id,
          externalId: user.id,
        },
      },
      { upsert: true },
    );

    // 9. Lấy số dư mới sau khi nạp để xác nhận
    const updatedAccount = await fineract.getSavingsAccount(fineractAccountId);
    const newAvailable = updatedAccount?.summary?.availableBalance ?? currentAvailable + depositAmount;
    const newTotal = updatedAccount?.summary?.accountBalance ?? currentTotal + depositAmount;

    console.log('\n===============================================================');
    console.log('🎉 TỔNG KẾT GIAO DỊCH NẠP TIỀN THÀNH CÔNG');
    console.log('===============================================================');
    console.log(`   Khách hàng          : ${user.fullName} (${user.phoneNumber})`);
    console.log(`   Số tài khoản        : ${accountNo} (Fineract #${fineractAccountId})`);
    console.log(`   Ngân hàng liên kết  : ${cleanBankName}`);
    console.log(`   Số dư ban đầu       : ${formatVnd(currentAvailable)}`);
    console.log(`   Số tiền đã nạp      : ${formatVnd(depositAmount)}`);
    console.log(`   👉 Số dư khả dụng mới: ${formatVnd(newAvailable)}`);
    console.log(`   👉 Tổng số dư        : ${formatVnd(newTotal)}`);
    console.log('===============================================================');
    console.log('📱 Bây giờ bạn có thể mở ứng dụng di động để kiểm tra và đầu tư!');
  } catch (error: any) {
    console.error('\n❌ Đã xảy ra lỗi trong quá trình nạp tiền:');
    console.error(error.message || error);
    process.exitCode = 1;
  } finally {
    await connection.close();
  }
}

main();
