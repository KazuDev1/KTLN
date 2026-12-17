'use strict';

const crypto = require('node:crypto');
const fs = require('node:fs');
const path = require('node:path');

const backendDir = path.resolve(__dirname, '..', 'backend');
const dotenv = require(path.join(backendDir, 'node_modules', 'dotenv'));
const mongoose = require(path.join(backendDir, 'node_modules', 'mongoose'));

dotenv.config({ path: path.join(backendDir, '.env') });

const SEED_SOURCE = 'pera-production-history-v1';
const DAY_MS = 86_400_000;
const HISTORY_START = new Date('2025-10-01T01:00:00.000Z');
const BASE32_CROCKFORD = '0123456789abcdefghjkmnpqrstvwxyz';
const PBKDF2_ITERATIONS = 120_000;
const TARGET_TOTAL_USERS = 200;
const TARGET_APPROVED_EKYC = 180;
const CREDIT_SCORE_MIN = 403;
const CREDIT_SCORE_MAX = 706;

const LAST_NAMES = [
  'Nguyễn', 'Trần', 'Lê', 'Phạm', 'Hoàng', 'Huỳnh', 'Phan', 'Vũ', 'Võ',
  'Đặng', 'Bùi', 'Đỗ', 'Hồ', 'Ngô', 'Dương', 'Lý', 'Đào', 'Đinh', 'Tạ', 'Trương',
];
const MIDDLE_MALE = ['Minh', 'Hoàng', 'Quốc', 'Gia', 'Văn', 'Thanh', 'Đức', 'Anh', 'Tuấn', 'Hữu'];
const FIRST_MALE = [
  'Tuấn', 'Phúc', 'Bảo', 'Hùng', 'Hải', 'Nam', 'Khang', 'Long', 'Dũng', 'Huy',
  'Khôi', 'Quân', 'Đạt', 'Sơn', 'Tùng', 'Vinh', 'Khoa', 'Thịnh', 'Cường', 'Kiên',
];
const MIDDLE_FEMALE = ['Thị', 'Ngọc', 'Phương', 'Minh', 'Thu', 'Hồng', 'Bảo', 'Khánh', 'Thanh', 'Mỹ'];
const FIRST_FEMALE = [
  'Thảo', 'Hân', 'Trang', 'Linh', 'Nhi', 'Vy', 'Anh', 'Hương', 'Nhung', 'Oanh',
  'Quỳnh', 'Châu', 'Yến', 'Mai', 'Hà', 'Tâm', 'Uyên', 'Ngân', 'Tú', 'Diệp',
];
const PROVINCES = [
  { code: '079', city: 'TP. Hồ Chí Minh', streets: ['Nguyễn Văn Cừ, Q.5', 'Phan Xích Long, Q.Phú Nhuận', 'Cách Mạng Tháng 8, Q.3', 'Nguyễn Thị Minh Khai, Q.1', 'Lê Văn Sỹ, Q.Tân Bình', 'Phạm Văn Đồng, TP. Thủ Đức'] },
  { code: '001', city: 'Hà Nội', streets: ['Thái Hà, Q.Đống Đa', 'Trần Duy Hưng, Q.Cầu Giấy', 'Láng Hạ, Q.Ba Đình', 'Nguyễn Trãi, Q.Thanh Xuân', 'Phố Huế, Q.Hai Bà Trưng'] },
  { code: '048', city: 'Đà Nẵng', streets: ['Nguyễn Văn Linh, Q.Hải Châu', 'Lê Duẩn, Q.Thanh Khê', 'Ngô Quyền, Q.Sơn Trà'] },
  { code: '031', city: 'Hải Phòng', streets: ['Lạch Tray, Q.Ngô Quyền', 'Tô Hiệu, Q.Lê Chân'] },
  { code: '092', city: 'Cần Thơ', streets: ['30 Tháng 4, Q.Ninh Kiều', 'Mậu Thân, Q.Ninh Kiều'] },
  { code: '074', city: 'Bình Dương', streets: ['Đại lộ Bình Dương, TP. Thủ Dầu Một', 'Nguyễn Thị Minh Khai, TP. Dĩ An'] },
  { code: '075', city: 'Đồng Nai', streets: ['Phạm Văn Thuận, TP. Biên Hòa', 'Đồng Khởi, TP. Biên Hòa'] },
  { code: '056', city: 'Khánh Hòa', streets: ['Trần Phú, TP. Nha Trang', 'Thái Nguyên, TP. Nha Trang'] },
];
const EMPLOYERS = [
  'Công ty TNHH Phần mềm FPT', 'Công ty CP VNG', 'Tập đoàn Viettel', 'Công ty CP Bán lẻ FPT',
  'Công ty TNHH Shopee Việt Nam', 'Công ty CP Thế Giới Di Động', 'Ngân hàng TMCP Á Châu (ACB)',
  'Công ty TNHH Grab Việt Nam', 'Công ty CP Masan Consumer', 'Công ty CP Sữa Việt Nam (Vinamilk)',
  'Công ty TNHH Intel Products Việt Nam', 'Công ty CP Tập đoàn Hòa Phát', 'Công ty CP Công nghệ MoMo',
  'Bệnh viện Đại học Y Dược TP.HCM', 'Hộ kinh doanh Thương mại Dịch vụ',
];
const BANKS = [
  'Vietcombank', 'Techcombank', 'MB Bank', 'ACB', 'BIDV', 'VietinBank', 'VPBank', 'TPBank', 'Sacombank', 'HDBank',
];
const PURPOSES = [
  { intent: 'PERSONAL', text: 'Chi tiêu gia đình và mua sắm thiết bị sinh hoạt' },
  { intent: 'HOMEIMPROVEMENT', text: 'Sửa chữa, nâng cấp không gian nhà ở' },
  { intent: 'EDUCATION', text: 'Thanh toán học phí và chứng chỉ chuyên môn' },
  { intent: 'MEDICAL', text: 'Chi phí khám chữa bệnh và chăm sóc sức khỏe' },
  { intent: 'VENTURE', text: 'Bổ sung vốn lưu động kinh doanh hộ cá thể' },
  { intent: 'DEBTCONSOLIDATION', text: 'Cơ cấu và hợp nhất các khoản chi tiêu định kỳ' },
];
const OVERDUE_REASONS = [
  'Khách hàng gặp khó khăn tạm thời về dòng tiền cuối năm, đề nghị giãn kỳ trả nợ thêm 2 tháng.',
  'Thu nhập kinh doanh theo mùa giảm nhẹ, xin điều chỉnh lịch thanh toán để đảm bảo khả năng tất toán đủ.',
  'Đề xuất cơ cấu lại ngày đến hạn khớp với chu kỳ nhận lương hàng tháng.',
];

function createPrng(seed = 20251001) {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function stableId(prefix, key) {
  const digest = crypto.createHash('sha256').update(`pera-prod-hist:${prefix}:${key}`).digest();
  let str = BASE32_CROCKFORD[(digest[0] >> 5) & 0x07] + BASE32_CROCKFORD[digest[0] & 0x1f];
  let bitBuffer = 0;
  let bitCount = 0;
  for (let i = 1; i < 16; i += 1) {
    bitBuffer = (bitBuffer << 8) | digest[i];
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      str += BASE32_CROCKFORD[(bitBuffer >> bitCount) & 0x1f];
    }
  }
  return `${prefix}_${str}`;
}

function stableRefCode(prefix, key) {
  const digest = crypto.createHash('sha256').update(`ref:${prefix}:${key}`).digest('hex').toUpperCase();
  return `${prefix}${digest.slice(0, 10)}`;
}

function sha256Hex(input) {
  return crypto.createHash('sha256').update(input).digest('hex');
}

function canonicalSerialize(value) {
  if (value === null) return 'null';
  if (typeof value === 'string' || typeof value === 'boolean') return JSON.stringify(value);
  if (typeof value === 'number') return JSON.stringify(value);
  if (value instanceof Date) return JSON.stringify(value.toISOString());
  if (Array.isArray(value)) return `[${value.map(canonicalSerialize).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalSerialize(value[key])}`)
      .join(',')}}`;
  }
  throw new TypeError(`Unsupported canonical value type: ${typeof value}`);
}

function dec(numOrStr) {
  const num = Number(numOrStr);
  return mongoose.Types.Decimal128.fromString(Number.isFinite(num) ? num.toFixed(2) : '0.00');
}

function decExact(value, dp = 2) {
  return mongoose.Types.Decimal128.fromString(Number(value).toFixed(dp));
}

function hashPbkdf2(plainText) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.pbkdf2Sync(plainText, salt, PBKDF2_ITERATIONS, 32, 'sha256');
  return `pbkdf2:${PBKDF2_ITERATIONS}:${salt}:${derived.toString('hex')}`;
}

const BASE32_TOTP_ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

function generateTotpSecret() {
  const buffer = crypto.randomBytes(20);
  let bits = 0;
  let value = 0;
  let output = '';
  for (let i = 0; i < buffer.length; i += 1) {
    value = (value << 8) | buffer[i];
    bits += 8;
    while (bits >= 5) {
      output += BASE32_TOTP_ALPHABET[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) {
    output += BASE32_TOTP_ALPHABET[(value << (5 - bits)) & 31];
  }
  return output;
}

function encryptAes256Gcm(plaintext, keyBase64) {
  const key = Buffer.from(keyBase64, 'base64');
  if (key.length !== 32) {
    throw new Error('SMART_OTP_ENCRYPTION_KEY must decode to 32 bytes (AES-256-GCM).');
  }
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv('aes-256-gcm', key, iv, { authTagLength: 16 });
  const encrypted = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString('base64')}:${encrypted.toString('base64')}:${tag.toString('base64')}`;
}

function slugifyVietnamese(input) {
  return input
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '.')
    .replace(/^\.+|\.+$/g, '');
}

function buildCitizenId(provinceCode, birthYear, gender, serial) {
  const centuryCode = birthYear >= 2000
    ? (gender === 'MALE' ? '2' : '3')
    : (gender === 'MALE' ? '0' : '1');
  return `${provinceCode}${centuryCode}${String(birthYear).slice(-2)}${String(serial).padStart(6, '0')}`;
}

function addDays(date, days) {
  return new Date(date.getTime() + days * DAY_MS);
}

function clampDate(date, maxDate) {
  return date.getTime() > maxDate.getTime() ? new Date(maxDate.getTime()) : date;
}

const SCRIPT_STARTED_AT = Number(process.env.SEED_ALL_STARTED_AT) || Date.now();
const LOCAL_STARTED_AT = Date.now();

function formatClock(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  if (hours > 0) {
    return `${hours}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
  }
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}`;
}

function formatDuration(ms) {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000));
  const hours = Math.floor(totalSeconds / 3600);
  const mins = Math.floor((totalSeconds % 3600) / 60);
  const secs = totalSeconds % 60;
  const exactSec = (ms / 1000).toFixed(1);
  if (hours > 0) {
    return `${hours}h ${String(mins).padStart(2, '0')}m ${String(secs).padStart(2, '0')}s (${exactSec}s)`;
  }
  return `${mins}m ${String(secs).padStart(2, '0')}s (${exactSec}s)`;
}

const USE_LIVE_PROGRESS = Boolean(process.stdout.isTTY || process.env.FORCE_PROGRESS_TTY === '1');
let activeProgress = null;
let progressTicker = null;

function clearProgressTicker() {
  if (progressTicker) {
    clearInterval(progressTicker);
    progressTicker = null;
  }
  activeProgress = null;
}

function drawProgressLine({ label, current, total, width }) {
  const safeTotal = Math.max(1, total);
  const clamped = Math.min(safeTotal, Math.max(0, current));
  const ratio = clamped / safeTotal;
  const filled = Math.round(ratio * width);
  const pct = String(Math.round(ratio * 100)).padStart(3, ' ');
  const elapsedClock = formatClock(Date.now() - SCRIPT_STARTED_AT);
  const line = `  ${label}: [${'█'.repeat(filled)}${'░'.repeat(width - filled)}] ${pct}% (${clamped}/${safeTotal}) | Elapsed ${elapsedClock}`;
  if (USE_LIVE_PROGRESS) {
    process.stdout.write(`\r${line}\x1b[K${clamped === safeTotal ? '\n' : ''}`);
  } else if (clamped === safeTotal || clamped === 0 || clamped % 50 === 0) {
    console.info(line);
  }
}

function renderProgress(label, current, total, width = 20) {
  const safeTotal = Math.max(1, total);
  const clamped = Math.min(safeTotal, Math.max(0, current));
  drawProgressLine({ label, current: clamped, total: safeTotal, width });
  if (!USE_LIVE_PROGRESS) return;
  if (clamped >= safeTotal) {
    clearProgressTicker();
    return;
  }
  activeProgress = { label, current: clamped, total: safeTotal, width };
  if (!progressTicker) {
    progressTicker = setInterval(() => {
      if (activeProgress) drawProgressLine(activeProgress);
    }, 1000);
    if (typeof progressTicker.unref === 'function') progressTicker.unref();
  }
}

async function insertManyChunked(col, docs, chunkSize = 500) {
  if (!docs.length) return 0;
  let inserted = 0;
  for (let i = 0; i < docs.length; i += chunkSize) {
    const slice = docs.slice(i, i + chunkSize);
    await col.insertMany(slice, { ordered: false });
    inserted += slice.length;
  }
  return inserted;
}

function parseArgs(argv) {
  const [flag = '--dry-run', ...extra] = argv;
  if (!['--dry-run', '--apply', '--blockchain-backfill', '--backfill-ai'].includes(flag) || extra.length) {
    throw new Error('Usage: node scripts/seed-production-history.cjs [--dry-run|--apply|--blockchain-backfill|--backfill-ai]');
  }
  return { mode: flag.slice(2) };
}

function buildNewUsers(rand, countBorrowers, countInvestors, unapprovedTarget, existingPhones, existingEmails, existingCccdHashes, endDate) {
  const spanMs = endDate.getTime() - HISTORY_START.getTime();
  const totalNew = countBorrowers + countInvestors;
  const users = [];
  const usedPhones = new Set(existingPhones);
  const usedEmails = new Set(existingEmails);
  const usedCccd = new Set(existingCccdHashes);

  // Build eKYC status pool for new users so total approved hits 180 and unapproved hits 20
  const ekycStatuses = [];
  const approvedNew = Math.max(0, totalNew - unapprovedTarget);
  for (let i = 0; i < approvedNew; i += 1) ekycStatuses.push('APPROVED');
  for (let i = 0; i < unapprovedTarget; i += 1) {
    if (i % 4 === 0) ekycStatuses.push('NEEDS_UPDATE');
    else if (i % 7 === 0) ekycStatuses.push('REJECTED');
    else ekycStatuses.push('SUBMITTED');
  }

  for (let i = 0; i < totalNew; i += 1) {
    const role = i < countBorrowers ? 'BORROWER' : 'INVESTOR';
    const gender = rand() < 0.54 ? 'MALE' : 'FEMALE';
    const last = LAST_NAMES[Math.floor(rand() * LAST_NAMES.length)];
    const mid = gender === 'MALE'
      ? MIDDLE_MALE[Math.floor(rand() * MIDDLE_MALE.length)]
      : MIDDLE_FEMALE[Math.floor(rand() * MIDDLE_FEMALE.length)];
    const first = gender === 'MALE'
      ? FIRST_MALE[Math.floor(rand() * FIRST_MALE.length)]
      : FIRST_FEMALE[Math.floor(rand() * FIRST_FEMALE.length)];
    const fullName = `${last} ${mid} ${first}`;

    const birthYear = 1978 + Math.floor(rand() * 24);
    const birthMonth = 1 + Math.floor(rand() * 12);
    const birthDay = 1 + Math.floor(rand() * 28);
    const dateOfBirth = new Date(`${birthYear}-${String(birthMonth).padStart(2, '0')}-${String(birthDay).padStart(2, '0')}T00:00:00.000Z`);

    let phone;
    let phoneTry = 0;
    do {
      const prefix = ['90', '91', '93', '96', '97', '98', '34', '38', '70', '79'][Math.floor(rand() * 10)];
      const tail = String(1_000_000 + Math.floor(rand() * 8_999_999));
      phone = `+84${prefix}${tail}`;
      phoneTry += 1;
    } while (usedPhones.has(phone) && phoneTry < 100);
    usedPhones.add(phone);

    const baseSlug = slugifyVietnamese(fullName);
    let email = `${baseSlug}.${i + 31}@gmail.com`;
    let emailSuffix = i + 31;
    while (usedEmails.has(email)) {
      emailSuffix += 1;
      email = `${baseSlug}.${emailSuffix}@gmail.com`;
    }
    usedEmails.add(email);

    const prov = PROVINCES[Math.floor(rand() * PROVINCES.length)];
    const street = prov.streets[Math.floor(rand() * prov.streets.length)];
    const houseNo = 10 + Math.floor(rand() * 480);
    const address = `${houseNo} ${street}, ${prov.city}`;

    let citizenId;
    let citizenIdHash;
    let serial = 700_000 + i * 17 + Math.floor(rand() * 13);
    do {
      serial += 1;
      citizenId = buildCitizenId(prov.code, birthYear, gender, serial % 999999);
      citizenIdHash = sha256Hex(citizenId);
    } while (usedCccd.has(citizenIdHash));
    usedCccd.add(citizenIdHash);

    // Slight growth curve over 14 months (Oct 2025 -> Dec 2026)
    const u = Math.pow(rand(), 0.78);
    const createdAt = new Date(HISTORY_START.getTime() + Math.floor(u * (spanMs - 2 * DAY_MS)));
    const lastLoginAt = clampDate(addDays(createdAt, 1 + Math.floor(rand() * 40)), endDate);

    // Spread unapproved statuses mainly toward investors or late-joined users, keeping many approved early borrowers
    const ekycStatus = ekycStatuses[i];
    const id = stableId('usr', `user-${i + 31}-${email}`);

    const monthlyIncome = role === 'BORROWER'
      ? (12 + Math.floor(rand() * 54)) * 1_000_000
      : (35 + Math.floor(rand() * 110)) * 1_000_000;
    // Bias initial borrower credit scores across eligible bands [480..706] (~82% GOOD-EXCELLENT, ~18% FAIR-AVERAGE)
    // and assign clean initial debtGroup = 1. Overdue/defaulted cohorts are downgraded later based on real loan DPD.
    const creditScore = role === 'BORROWER'
      ? (rand() < 0.82
        ? Math.min(CREDIT_SCORE_MAX, 572 + Math.floor(rand() * 135))
        : 480 + Math.floor(rand() * 92))
      : Math.min(CREDIT_SCORE_MAX, Math.max(455, 475 + Math.floor(rand() * 232)));

    users.push({
      id,
      index: 31 + i,
      role,
      fullName,
      username: email.split('@')[0],
      phone,
      email,
      gender,
      dateOfBirth,
      ekycStatus,
      citizenIdMasked: `${citizenId.slice(0, 4)}****${citizenId.slice(-4)}`,
      citizenIdHash,
      address,
      createdAt,
      lastLoginAt,
      employmentStatus: rand() < 0.72 ? 'EMPLOYED' : (rand() < 0.85 ? 'SELF_EMPLOYED' : 'BUSINESS_OWNER'),
      employerName: EMPLOYERS[Math.floor(rand() * EMPLOYERS.length)],
      monthlyIncome,
      homeOwnership: ['OWN', 'RENT', 'MORTGAGE', 'OTHER'][Math.floor(rand() * 4)],
      employmentLengthYears: 1 + Math.floor(rand() * 12),
      creditScore,
      debtGroup: 1,
      bankName: BANKS[Math.floor(rand() * BANKS.length)],
      bankAccountSuffix: String(1000 + Math.floor(rand() * 8999)),
      riskTolerance: ['CONSERVATIVE', 'MODERATE', 'AGGRESSIVE'][Math.floor(rand() * 3)],
      investmentTier: monthlyIncome >= 85_000_000 ? 'VIP' : (monthlyIncome >= 55_000_000 ? 'GOLD' : 'STANDARD'),
    });
  }
  return users;
}

function toNum(val, fallback = 0) {
  if (val == null) return fallback;
  const n = Number(val.toString ? val.toString() : val);
  return Number.isFinite(n) ? n : fallback;
}

async function postWorkflowEventWithRetry(gatewayUrl, token, payload) {
  const body = JSON.stringify(payload);
  for (let attempt = 0; attempt < 4; attempt += 1) {
    try {
      const res = await fetch(`${gatewayUrl}/api/v1/workflow-events`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          authorization: `Bearer ${token}`,
        },
        body,
        signal: AbortSignal.timeout(20_000),
      });
      if (res.ok) return;
      const errText = await res.text().catch(() => '');
      if (res.status < 500 || attempt === 3) {
        throw new Error(`Blockchain write failed (${res.status}) [${payload.eventType} ${payload.aggregateId}]: ${errText}`);
      }
    } catch (err) {
      if (attempt === 3) {
        const cause = err?.cause?.code || err?.cause?.message || '';
        throw new Error(`${err?.message || err}${cause ? ` (${cause})` : ''}`);
      }
      await new Promise((r) => setTimeout(r, 400 * (attempt + 1)));
    }
  }
}

async function backfillBlockchainForAllUsers(db) {
  const gatewayUrl = (process.env.BLOCKCHAIN_GATEWAY_URL || '').replace(/\/+$/, '');
  const token = process.env.BLOCKCHAIN_GATEWAY_AUTH_TOKEN || '';
  if (process.env.BLOCKCHAIN_ENABLED !== 'true' || !gatewayUrl || token.length < 32) {
    return { borrowersCovered: 0, investorsCovered: 0, eventsSent: 0 };
  }
  try {
    const health = await fetch(`${gatewayUrl}/health`, { signal: AbortSignal.timeout(2500) });
    if (!health.ok) return { borrowersCovered: 0, investorsCovered: 0, eventsSent: 0 };
  } catch {
    return { borrowersCovered: 0, investorsCovered: 0, eventsSent: 0 };
  }

  // Pick one rich representative loan per distinct borrower (preferring disbursed loans)
  const allLoans = await db.collection('loans')
    .find({}, {
      projection: {
        id: 1, borrowerId: 1, amount: 1, annualInterestRate: 1, termMonths: 1,
        currency: 1, status: 1, disbursementStatus: 1, disbursedAt: 1,
        actualDisbursementDate: 1, createdAt: 1, submittedAt: 1,
      },
    })
    .sort({ createdAt: -1 })
    .toArray();

  const loanPriority = (l) => {
    if (l.disbursementStatus === 'COMPLETED' || ['COMPLETED', 'ACTIVE', 'OVERDUE'].includes(l.status)) return 3;
    if (['FUNDED', 'FUNDING'].includes(l.status)) return 2;
    return 1;
  };
  const repLoanByBorrower = new Map();
  const loanById = new Map();
  for (const loan of allLoans) {
    loanById.set(loan.id, loan);
    const prev = repLoanByBorrower.get(loan.borrowerId);
    if (!prev || loanPriority(loan) > loanPriority(prev)) {
      repLoanByBorrower.set(loan.borrowerId, loan);
    }
  }

  // Pick one representative investment per distinct investor
  const allInvestments = await db.collection('investments')
    .find({ status: { $in: ['COMPLETED', 'ACTIVE', 'CONFIRMED', 'TRANSFERRED'] } }, {
      projection: {
        id: 1, investorId: 1, loanId: 1, amount: 1, acceptedAt: 1, signedAt: 1, createdAt: 1,
      },
    })
    .sort({ createdAt: -1 })
    .toArray();

  const repInvByInvestor = new Map();
  for (const inv of allInvestments) {
    if (!repInvByInvestor.has(inv.investorId) && loanById.has(inv.loanId)) {
      repInvByInvestor.set(inv.investorId, inv);
    }
  }

  const targetLoanIds = [...new Set([
    ...[...repLoanByBorrower.values()].map((l) => l.id),
    ...[...repInvByInvestor.values()].map((i) => i.loanId),
  ])];

  const [contracts, feeTxs, repayments] = await Promise.all([
    db.collection('contracts').find({ loanId: { $in: targetLoanIds }, scope: 'FUNDED', status: 'ACTIVE' }).toArray(),
    db.collection('platform_fee_transactions').find({ loanId: { $in: targetLoanIds } }).toArray(),
    db.collection('payments').find({ loanId: { $in: targetLoanIds }, type: 'REPAYMENT', status: 'COMPLETED' }).sort({ completedAt: 1 }).toArray(),
  ]);

  const contractByLoan = new Map(contracts.map((c) => [c.loanId, c]));
  const feeByLoan = new Map(feeTxs.map((f) => [f.loanId, f]));
  const firstRepaymentByLoan = new Map();
  for (const rep of repayments) {
    if (!firstRepaymentByLoan.has(rep.loanId)) firstRepaymentByLoan.set(rep.loanId, rep);
  }

  const payloads = [];
  const enqueueEvent = (aggregateId, ev) => {
    const occurredAtIso = new Date(ev.occurredAt || Date.now()).toISOString();
    const eventId = sha256Hex(canonicalSerialize({
      aggregateId,
      aggregateType: 'LOAN',
      eventType: ev.eventType,
      idempotencyKey: `${ev.idempotencyKey}:${occurredAtIso}`,
    }));
    const detailsJson = canonicalSerialize(ev.details);
    payloads.push({
      eventId,
      aggregateType: 'LOAN',
      aggregateId,
      eventType: ev.eventType,
      actorRole: ev.actorRole,
      actorRef: sha256Hex(`actor:${ev.actorId}`),
      subjectRef: sha256Hex(`actor:${ev.subjectId}`),
      detailsHash: sha256Hex(detailsJson),
      detailsJson,
      occurredAt: occurredAtIso,
    });
  };

  for (const loan of repLoanByBorrower.values()) {
    const amountStr = String(Math.max(1, Math.round(toNum(loan.amount, 10_000_000))));
    const rateStr = toNum(loan.annualInterestRate, 14.4).toFixed(2);
    const termStr = String(loan.termMonths || 12);
    const createdAt = new Date(loan.createdAt || loan.submittedAt || Date.now());

    enqueueEvent(loan.id, {
      eventType: 'LOAN_DRAFT_CREATED',
      actorRole: 'BORROWER',
      actorId: loan.borrowerId,
      subjectId: loan.borrowerId,
      idempotencyKey: `hist-draft:${loan.id}`,
      occurredAt: createdAt,
      details: { amount: amountStr, annualInterestRate: rateStr, currency: 'VND', termMonths: termStr },
    });

    enqueueEvent(loan.id, {
      eventType: 'LOAN_APPLICATION_SUBMITTED',
      actorRole: 'BORROWER',
      actorId: loan.borrowerId,
      subjectId: loan.borrowerId,
      idempotencyKey: `hist-submit:${loan.id}`,
      occurredAt: addDays(createdAt, 0.02),
      details: {
        amount: amountStr,
        annualInterestRate: rateStr,
        applicationHash: sha256Hex(`app:${loan.id}:${amountStr}`),
        currency: 'VND',
        termMonths: termStr,
      },
    });

    const contractDoc = contractByLoan.get(loan.id);
    if (contractDoc?.documentHash) {
      enqueueEvent(loan.id, {
        eventType: 'CONTRACT_SIGNED',
        actorRole: 'BORROWER',
        actorId: loan.borrowerId,
        subjectId: loan.borrowerId,
        idempotencyKey: `hist-contract:${contractDoc.id}`,
        occurredAt: contractDoc.finalizedAt || contractDoc.signedAt || createdAt,
        details: {
          contractHash: contractDoc.documentHash,
          signatureHash: sha256Hex(`sig:${contractDoc.id}`),
          signatureMethod: contractDoc.borrowerAcceptance?.signatureMethod || 'HANDWRITTEN',
          version: String(contractDoc.version || 1),
        },
      });
    }

    const disbDate = loan.disbursedAt || loan.actualDisbursementDate;
    if (disbDate) {
      const feeDoc = feeByLoan.get(loan.id);
      const netDisb = Math.max(1, Math.round(toNum(feeDoc?.netDisbursement, toNum(loan.amount) * 0.985)));
      const feeAmt = Math.max(0, Math.round(toNum(feeDoc?.feeAmount, toNum(loan.amount) * 0.015)));
      enqueueEvent(loan.id, {
        eventType: 'LOAN_DISBURSED',
        actorRole: 'SYSTEM',
        actorId: 'FINERACT_DISBURSEMENT_WORKER',
        subjectId: loan.borrowerId,
        idempotencyKey: `hist-disbursed:${loan.id}`,
        occurredAt: disbDate,
        details: {
          amount: String(netDisb),
          currency: 'VND',
          disbursementHash: sha256Hex(`disb:${loan.id}:${feeAmt}:${netDisb}`),
        },
      });
    }

    const firstRep = firstRepaymentByLoan.get(loan.id);
    if (firstRep) {
      const repAmt = Math.max(1, Math.round(toNum(firstRep.amount)));
      enqueueEvent(loan.id, {
        eventType: 'LOAN_REPAYMENT_RECORDED',
        actorRole: 'BORROWER',
        actorId: loan.borrowerId,
        subjectId: loan.borrowerId,
        idempotencyKey: `hist-repay:${firstRep.id}`,
        occurredAt: firstRep.completedAt || firstRep.createdAt,
        details: {
          amount: String(repAmt),
          currency: 'VND',
          paymentHash: sha256Hex(`pay:${firstRep.id}`),
          repaymentId: firstRep.id,
          repaymentMode: firstRep.repaymentMode || 'INSTALLMENT',
        },
      });
    }
  }

  for (const inv of repInvByInvestor.values()) {
    const parentLoan = loanById.get(inv.loanId);
    const invAmt = Math.max(1, Math.round(toNum(inv.amount)));
    const loanAmt = Math.max(invAmt, Math.round(toNum(parentLoan.amount)));
    const ownershipBps = Math.max(1, Math.min(10000, Math.round((invAmt / loanAmt) * 10000)));
    const contractDoc = contractByLoan.get(inv.loanId);

    enqueueEvent(inv.loanId, {
      eventType: 'INVESTMENT_COMMITTED',
      actorRole: 'INVESTOR',
      actorId: inv.investorId,
      subjectId: parentLoan.borrowerId,
      idempotencyKey: `hist-inv:${inv.id}`,
      occurredAt: inv.acceptedAt || inv.signedAt || inv.createdAt || parentLoan.createdAt,
      details: {
        amount: String(invAmt),
        ...(contractDoc?.documentHash ? { contractHash: contractDoc.documentHash } : {}),
        currency: 'VND',
        investmentId: inv.id,
        loanId: inv.loanId,
        ownershipBps: String(ownershipBps),
        signatureMethod: 'HANDWRITTEN',
      },
    });
  }

  if (!payloads.length) {
    return { borrowersCovered: 0, investorsCovered: 0, eventsSent: 0 };
  }

  const CONCURRENCY = Math.min(20, Math.max(1, Number(process.env.SEED_BLOCKCHAIN_CONCURRENCY) || 10));
  let cursor = 0;
  let sent = 0;
  renderProgress('Phase 5/5 Blockchain', 0, payloads.length);

  async function worker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= payloads.length) return;
      await postWorkflowEventWithRetry(gatewayUrl, token, payloads[idx]);
      sent += 1;
      renderProgress('Phase 5/5 Blockchain', sent, payloads.length);
    }
  }

  await Promise.all(Array.from({ length: CONCURRENCY }, () => worker()));
  return {
    borrowersCovered: repLoanByBorrower.size,
    investorsCovered: repInvByInvestor.size,
    eventsSent: sent,
  };
}

const VALID_HOME_OWNERSHIP = new Set(['OWN', 'RENT', 'MORTGAGE', 'OTHER']);
const VALID_LOAN_INTENTS = new Set([
  'PERSONAL',
  'EDUCATION',
  'MEDICAL',
  'VENTURE',
  'HOMEIMPROVEMENT',
  'DEBTCONSOLIDATION',
]);
const TARGET_AI_MODEL_VERSION = 'xgboost-credit-risk-v1';

// Must match backend/src/modules/credit-score/policies/credit-score.policy.ts
const P2P_CREDIT_BANDS = [
  { minimumScore: 403, maximumScore: 454, rating: 'POOR', maxLoanAmount: 0, totalBorrowingLimit: 0, maxConcurrentLoans: 0 },
  { minimumScore: 455, maximumScore: 479, rating: 'BELOW_AVERAGE', maxLoanAmount: 5_000_000, totalBorrowingLimit: 5_000_000, maxConcurrentLoans: 1 },
  { minimumScore: 480, maximumScore: 544, rating: 'FAIR', maxLoanAmount: 20_000_000, totalBorrowingLimit: 20_000_000, maxConcurrentLoans: 2 },
  { minimumScore: 545, maximumScore: 571, rating: 'AVERAGE', maxLoanAmount: 50_000_000, totalBorrowingLimit: 50_000_000, maxConcurrentLoans: 3 },
  { minimumScore: 572, maximumScore: 605, rating: 'GOOD', maxLoanAmount: 100_000_000, totalBorrowingLimit: 100_000_000, maxConcurrentLoans: 4 },
  { minimumScore: 606, maximumScore: 644, rating: 'VERY_GOOD', maxLoanAmount: 150_000_000, totalBorrowingLimit: 150_000_000, maxConcurrentLoans: 5 },
  { minimumScore: 645, maximumScore: 706, rating: 'EXCELLENT', maxLoanAmount: 200_000_000, totalBorrowingLimit: 200_000_000, maxConcurrentLoans: 5 },
];
const DEV_DEBT_GROUP_THRESHOLDS = [9, 90, 180, 360];
const OPEN_CAPACITY_STATUSES = new Set([
  'APPLICATION',
  'FUNDING',
  'FUNDED',
  'ACTIVE',
  'OVERDUE',
]);

function getCreditBand(score) {
  const numeric = Number.isFinite(Number(score)) ? Number(score) : 500;
  const clamped = Math.max(CREDIT_SCORE_MIN, Math.min(CREDIT_SCORE_MAX, Math.round(numeric)));
  return P2P_CREDIT_BANDS.find((b) => clamped >= b.minimumScore && clamped <= b.maximumScore) || P2P_CREDIT_BANDS[0];
}

function determineDebtGroup(dpd) {
  const value = Number.isFinite(Number(dpd)) ? Number(dpd) : 0;
  const idx = DEV_DEBT_GROUP_THRESHOLDS.findIndex((threshold) => value <= threshold);
  return idx === -1 ? 5 : idx + 1;
}

function buildCohortPlan(approvedBorrowers, borrowerProfilesMap, existingOpenBorrowerIds, rand) {
  const shuffleCopy = (arr) => {
    const copy = [...arr];
    for (let i = copy.length - 1; i > 0; i -= 1) {
      const j = Math.floor(rand() * (i + 1));
      [copy[i], copy[j]] = [copy[j], copy[i]];
    }
    return copy;
  };

  const candidates = shuffleCopy(approvedBorrowers).filter((b) => {
    const prof = borrowerProfilesMap.get(b.id);
    const band = getCreditBand(prof?.creditScore ?? b.creditScore ?? 500);
    return band.maxLoanAmount > 0 && band.maxConcurrentLoans > 0;
  });

  const cleanCandidates = candidates.filter((b) => !existingOpenBorrowerIds.has(b.id));
  const twoSlotClean = cleanCandidates.filter((b) => {
    const prof = borrowerProfilesMap.get(b.id);
    return getCreditBand(prof?.creditScore ?? b.creditScore ?? 500).maxConcurrentLoans >= 2;
  });

  const severeDelinquencyBorrowers = twoSlotClean.slice(0, Math.min(18, Math.floor(twoSlotClean.length * 0.25)));
  const severeIds = new Set(severeDelinquencyBorrowers.map((b) => b.id));

  const mildPool = cleanCandidates.filter((b) => !severeIds.has(b.id));
  const mildOverdueBorrowers = mildPool.slice(0, Math.min(21, Math.floor(mildPool.length * 0.28)));
  const mildIds = new Set(mildOverdueBorrowers.map((b) => b.id));

  const primeBorrowers = candidates.filter((b) => !severeIds.has(b.id) && !mildIds.has(b.id));
  return {
    primeBorrowers,
    mildOverdueBorrowers,
    severeDelinquencyBorrowers,
    severeIds,
    mildIds,
  };
}

const LOAN_CATEGORY_SPEC = [
  ['DEFAULTED', 35],
  ['OVERDUE_LATE', 45],
  ['REVIEW', 25],
  ['FUNDING', 40],
  ['FUNDED', 20],
  ['RESCHEDULED', 20],
  ['ACTIVE', 180],
  ['SETTLED_NORMAL', 470],
  ['SETTLED_EARLY', 100],
  ['REJECTED', 40],
  ['CANCELLED', 25],
];

function buildOrderedLoanPlan() {
  const plan = [];
  for (const [category, count] of LOAN_CATEGORY_SPEC) {
    for (let k = 0; k < count; k += 1) plan.push(category);
  }
  return plan;
}

function assertLoanPolicyInvariants(loans, borrowerProfilesMap, cohortPlan, initialOpenExposure, initialOpenCount) {
  const expByBorrower = new Map(initialOpenExposure);
  const countByBorrower = new Map(initialOpenCount);
  const { severeIds, mildIds } = cohortPlan;

  for (const loan of loans) {
    const prof = borrowerProfilesMap.get(loan.borrowerId);
    if (!prof) throw new Error(`Policy violation: missing borrower_profile for ${loan.borrowerId}`);
    const origScore = prof._originalCreditScore ?? prof.creditScore;
    const band = getCreditBand(origScore);
    const amount = toNum(loan.amount, 0);
    const isOpen = OPEN_CAPACITY_STATUSES.has(loan.status);

    if (amount <= 0) throw new Error(`Policy violation: non-positive amount on ${loan.id}`);
    if (amount > band.maxLoanAmount) {
      throw new Error(`Policy violation: loan ${loan.id} amount ${amount} > band maxLoanAmount ${band.maxLoanAmount} (score=${origScore})`);
    }
    if (severeIds.has(loan.borrowerId) && isOpen && loan.repaymentStatus !== 'DEFAULTED') {
      throw new Error(`Policy violation: Cohort 3 borrower ${loan.borrowerId} has non-default open loan ${loan.id} (${loan.status})`);
    }
    if (mildIds.has(loan.borrowerId) && ['APPLICATION', 'FUNDING', 'FUNDED', 'ACTIVE'].includes(loan.status)) {
      throw new Error(`Policy violation: Cohort 2 overdue borrower ${loan.borrowerId} has ineligible open loan ${loan.id} (${loan.status})`);
    }
    if (!severeIds.has(loan.borrowerId) && !mildIds.has(loan.borrowerId) && (prof.debtGroup ?? 1) >= 3 && isOpen) {
      throw new Error(`Policy violation: debtGroup>=3 borrower ${loan.borrowerId} has open loan ${loan.id}`);
    }
    if (isOpen) {
      expByBorrower.set(loan.borrowerId, (expByBorrower.get(loan.borrowerId) ?? 0) + amount);
      countByBorrower.set(loan.borrowerId, (countByBorrower.get(loan.borrowerId) ?? 0) + 1);
    }
  }

  for (const [borrowerId, totalExp] of expByBorrower.entries()) {
    const prof = borrowerProfilesMap.get(borrowerId);
    const band = getCreditBand(prof?._originalCreditScore ?? prof?.creditScore);
    if (totalExp > band.totalBorrowingLimit) {
      throw new Error(`Policy violation: borrower ${borrowerId} open exposure ${totalExp} > limit ${band.totalBorrowingLimit}`);
    }
    const cnt = countByBorrower.get(borrowerId) ?? 0;
    if (cnt > band.maxConcurrentLoans) {
      throw new Error(`Policy violation: borrower ${borrowerId} open count ${cnt} > maxConcurrentLoans ${band.maxConcurrentLoans}`);
    }
  }
}

function ageFromDobUtc(value) {
  if (!value) return null;
  const dob = new Date(String(value));
  if (Number.isNaN(dob.getTime())) return null;
  const today = new Date();
  let age = today.getUTCFullYear() - dob.getUTCFullYear();
  const hasBirthdayPassed =
    today.getUTCMonth() > dob.getUTCMonth() ||
    (today.getUTCMonth() === dob.getUTCMonth() && today.getUTCDate() >= dob.getUTCDate());
  if (!hasBirthdayPassed) age -= 1;
  return age >= 18 && age <= 100 ? age : null;
}

function completedUtcYears(start, end) {
  let years = end.getUTCFullYear() - start.getUTCFullYear();
  const anniversaryReached =
    end.getUTCMonth() > start.getUTCMonth() ||
    (end.getUTCMonth() === start.getUTCMonth() && end.getUTCDate() >= start.getUTCDate());
  if (!anniversaryReached) years -= 1;
  return Math.max(0, years);
}

async function assertCreditScoringReady(aiBaseUrl) {
  const readyUrl = `${aiBaseUrl.replace(/\/+$/, '')}/ready`;
  let res;
  let body;
  try {
    res = await fetch(readyUrl, { signal: AbortSignal.timeout(3000) });
    body = await res.json().catch(() => null);
  } catch (error) {
    throw new Error(
      `Credit Scoring AI (credit_scoring_api) is unreachable at ${readyUrl} (${error?.message ?? error}). Start credit_scoring_api first (e.g. ".\\start-kltn.bat 2" or "uvicorn src.main:app --host 127.0.0.1 --port 8001").`,
    );
  }
  if (!res.ok || !body?.ready) {
    throw new Error(
      `Credit Scoring AI is not ready at ${readyUrl} (HTTP ${res.status}, ready=${Boolean(body?.ready)}). Check credit_scoring_api model artifacts before seeding.`,
    );
  }
}

async function normalizeAiInputPrerequisites(db, now) {
  const homeRes = await db.collection('borrower_profiles').updateMany(
    { homeOwnership: { $nin: [...VALID_HOME_OWNERSHIP] } },
    { $set: { homeOwnership: 'OTHER', updatedAt: now } },
  );
  const intentRes = await db.collection('loans').updateMany(
    { loanIntent: { $nin: [...VALID_LOAN_INTENTS] } },
    { $set: { loanIntent: 'PERSONAL', updatedAt: now } },
  );
  return {
    fixedHomeOwnership: homeRes.modifiedCount ?? 0,
    fixedLoanIntent: intentRes.modifiedCount ?? 0,
  };
}

function isDraftOrSignatureLoan(loan) {
  return loan.status === 'APPLICATION' && ['DRAFT', 'SIGNATURE'].includes(loan.applicationStep ?? '');
}

async function scoreLoansWithCreditScoringApi(db, loansList, { aiBaseUrl, apiKey, concurrency = 8 }) {
  const eligible = loansList.filter((l) => !isDraftOrSignatureLoan(l));
  if (eligible.length === 0) return { scored: 0, elapsedMs: 0 };

  const startedAt = Date.now();
  const borrowerIds = [...new Set(eligible.map((l) => l.borrowerId))];
  const [userRows, profileRows, ekycRows, earliestRows] = await Promise.all([
    db.collection('users')
      .find({ id: { $in: borrowerIds } })
      .project({ id: 1, dateOfBirth: 1 })
      .toArray(),
    db.collection('borrower_profiles')
      .find({ userId: { $in: borrowerIds } })
      .toArray(),
    db.collection('ekyc_profiles')
      .find({ userId: { $in: borrowerIds }, status: 'APPROVED' })
      .project({ userId: 1, dateOfBirth: 1 })
      .toArray(),
    db.collection('loans')
      .aggregate([
        { $match: { borrowerId: { $in: borrowerIds }, actualDisbursementDate: { $ne: null } } },
        { $group: { _id: '$borrowerId', minDate: { $min: '$actualDisbursementDate' } } },
      ])
      .toArray(),
  ]);

  const userMap = new Map(userRows.map((u) => [u.id, u]));
  const profileMap = new Map(profileRows.map((p) => [p.userId, p]));
  const ekycMap = new Map(ekycRows.map((e) => [e.userId, e]));
  const earliestDisbMap = new Map(
    earliestRows.map((r) => [r._id, r.minDate ? new Date(r.minDate) : null]),
  );

  // Also include in-memory loans not yet inserted (e.g. during --apply before insertMany)
  for (const l of loansList) {
    if (l.actualDisbursementDate) {
      const d = new Date(l.actualDisbursementDate);
      const prev = earliestDisbMap.get(l.borrowerId);
      if (!prev || d < prev) earliestDisbMap.set(l.borrowerId, d);
    }
  }

  const endpoint = `${aiBaseUrl.replace(/\/+$/, '')}/predict`;
  let cursor = 0;
  let completed = 0;
  renderProgress('Phase AI Scoring    ', 0, eligible.length);

  async function worker() {
    while (true) {
      const idx = cursor;
      cursor += 1;
      if (idx >= eligible.length) return;
      const loan = eligible[idx];
      const user = userMap.get(loan.borrowerId);
      const ekyc = ekycMap.get(loan.borrowerId);
      const profile = profileMap.get(loan.borrowerId);

      const age = ageFromDobUtc(user?.dateOfBirth || ekyc?.dateOfBirth);
      const monthlyIncome = toNum(profile?.monthlyIncome, 0);
      const homeOwnership = VALID_HOME_OWNERSHIP.has(profile?.homeOwnership)
        ? profile.homeOwnership
        : 'OTHER';
      const empLength = Number(profile?.employmentLengthYears ?? 1);
      const loanIntent = VALID_LOAN_INTENTS.has(loan.loanIntent)
        ? loan.loanIntent
        : 'PERSONAL';
      const loanAmount = toNum(loan.amount, 0);
      const annualRate = toNum(loan.annualInterestRate, 0);

      if (!age || monthlyIncome <= 0 || loanAmount <= 0 || !Number.isFinite(empLength)) {
        throw new Error(
          `Loan ${loan.id} (borrower ${loan.borrowerId}) has invalid AI input features: age=${age}, monthlyIncome=${monthlyIncome}, loanAmount=${loanAmount}, empLength=${empLength}`,
        );
      }

      const rawPercent = loanAmount / (monthlyIncome * 12);
      const loanPercentIncome = rawPercent > 1 ? 1 : rawPercent;
      const earliestDisb = earliestDisbMap.get(loan.borrowerId);
      const now = new Date();
      let credHistYears = 2;
      let credHistSource = 'MODEL_MINIMUM_FALLBACK';
      if (earliestDisb instanceof Date && !Number.isNaN(earliestDisb.getTime()) && earliestDisb <= now) {
        credHistYears = Math.max(completedUtcYears(earliestDisb, now), 2);
        credHistSource = 'INTERNAL_CREDIT_HISTORY';
      }

      const payload = {
        person_age: age,
        person_income: monthlyIncome,
        person_home_ownership: homeOwnership,
        person_emp_length: empLength,
        loan_intent: loanIntent,
        loan_amnt: loanAmount,
        loan_int_rate: annualRate,
        loan_percent_income: loanPercentIncome,
        cb_person_default_on_file: 'N',
        cb_person_cred_hist_length: credHistYears,
      };

      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(apiKey ? { 'X-Internal-API-Key': apiKey } : {}),
          'X-Loan-Application-Id': String(loan.id),
        },
        body: JSON.stringify(payload),
        signal: AbortSignal.timeout(10_000),
      });
      if (!res.ok) {
        const errText = await res.text().catch(() => '');
        throw new Error(`credit_scoring_api failed for loan ${loan.id}: HTTP ${res.status} ${errText}`);
      }
      const pred = await res.json();
      const scoredAt = new Date();
      const snapshot = {
        policyVersion: 'loan-risk-input-v2',
        capturedAt: scoredAt,
        features: {
          person_age: { value: age, source: 'EKYC_VERIFIED_DOB' },
          person_income: { value: monthlyIncome, source: 'USER_DECLARED' },
          person_home_ownership: { value: homeOwnership, source: 'USER_DECLARED' },
          person_emp_length: { value: empLength, source: 'USER_DECLARED' },
          loan_intent: { value: loanIntent, source: 'LOAN_APPLICATION' },
          loan_amnt: { value: loanAmount, source: 'LOAN_FINAL_TERMS' },
          loan_int_rate: { value: annualRate, source: 'LOAN_FINAL_TERMS' },
          cb_person_default_on_file: { value: 'N', source: 'SYSTEM_ASSUMPTION' },
          cb_person_cred_hist_length: { value: credHistYears, source: credHistSource },
          loan_percent_income: { value: loanPercentIncome, source: 'RUNTIME_DERIVED' },
        },
      };
      const inputHash = sha256Hex(canonicalSerialize(snapshot));

      Object.assign(loan, {
        loanIntent,
        aiPredictedStatus: pred.predicted_status,
        aiProbabilityOfDefault: pred.default_probability,
        aiRecommendation: pred.recommendation,
        aiRiskLevel: pred.risk_level,
        aiRiskScore: pred.credit_score,
        aiModelVersion: pred.model_version,
        aiScoredAt: scoredAt,
        aiScoringStatus: 'COMPLETED',
        aiScoringAttemptCount: 1,
        aiScoringLastAttemptAt: scoredAt,
        aiScoringFailureCode: null,
        aiScoringFailureCategory: null,
        aiScoringMissingInputs: [],
        aiScoringNextRetryAt: null,
        aiInputHash: inputHash,
        aiInputSnapshot: snapshot,
      });

      completed += 1;
      renderProgress('Phase AI Scoring    ', completed, eligible.length);
    }
  }

  await Promise.all(Array.from({ length: Math.min(concurrency, eligible.length) }, () => worker()));
  return { scored: completed, elapsedMs: Date.now() - startedAt };
}

async function backfillMissingAiScores(db, { aiBaseUrl, apiKey, now }) {
  const prep = await normalizeAiInputPrerequisites(db, now);
  const query = {
    $nor: [
      { status: 'APPLICATION', applicationStep: { $in: ['DRAFT', 'SIGNATURE'] } },
    ],
    $or: [
      { aiScoringStatus: { $ne: 'COMPLETED' } },
      { aiInputHash: { $in: [null, ''] } },
      { aiInputHash: { $exists: false } },
      { aiModelVersion: { $ne: TARGET_AI_MODEL_VERSION } },
    ],
  };
  const targetLoans = await db.collection('loans').find(query).toArray();
  const { scored, elapsedMs } = await scoreLoansWithCreditScoringApi(db, targetLoans, {
    aiBaseUrl,
    apiKey,
    concurrency: 8,
  });

  if (targetLoans.length > 0) {
    const ops = targetLoans.map((loan) => ({
      updateOne: {
        filter: { _id: loan._id },
        update: {
          $set: {
            loanIntent: loan.loanIntent,
            aiPredictedStatus: loan.aiPredictedStatus,
            aiProbabilityOfDefault: loan.aiProbabilityOfDefault,
            aiRecommendation: loan.aiRecommendation,
            aiRiskLevel: loan.aiRiskLevel,
            aiRiskScore: loan.aiRiskScore,
            aiModelVersion: loan.aiModelVersion,
            aiScoredAt: loan.aiScoredAt,
            aiScoringStatus: loan.aiScoringStatus,
            aiScoringAttemptCount: loan.aiScoringAttemptCount,
            aiScoringLastAttemptAt: loan.aiScoringLastAttemptAt,
            aiScoringFailureCode: loan.aiScoringFailureCode,
            aiScoringFailureCategory: loan.aiScoringFailureCategory,
            aiScoringMissingInputs: loan.aiScoringMissingInputs,
            aiScoringNextRetryAt: loan.aiScoringNextRetryAt,
            aiInputHash: loan.aiInputHash,
            aiInputSnapshot: loan.aiInputSnapshot,
          },
        },
      },
    }));
    for (let i = 0; i < ops.length; i += 500) {
      await db.collection('loans').bulkWrite(ops.slice(i, i + 500), { ordered: false });
    }
  }
  return { ...prep, scored, elapsedMs };
}

async function main() {
  const { mode } = parseArgs(process.argv.slice(2));
  const now = new Date();
  const nodeEnv = process.env.NODE_ENV || 'development';
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'p2p_lending';
  const aiBaseUrl = (process.env.CREDIT_SCORING_API_URL || 'http://127.0.0.1:8001').replace(/\/+$/, '');
  const aiApiKey = process.env.CREDIT_SCORING_INTERNAL_API_KEY || '';
  const localMongo = /^mongodb:\/\/(?:[^/@]+@)?(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?]|$)/i;

  if (nodeEnv !== 'development' || !localMongo.test(uri ?? '') || !/^[a-z0-9_]+$/i.test(dbName)) {
    throw new Error('Configure a local development database in backend/.env.');
  }

  if (mode === 'dry-run') {
    console.log('[DRY-RUN] seed-production-history.cjs plan:');
    console.log('  - Require credit_scoring_api (/ready) to be up before seeding or backfilling AI');
    console.log('  - Top up customers to 200 total (~180 APPROVED eKYC, ~20 unapproved)');
    console.log('  - Backfill registration_jobs, smart_otp_credentials, auto_invest_configs');
    console.log('  - Partition borrowers into Cohort 1 (Prime debtGroup=1), Cohort 2 (Overdue debtGroup=2), Cohort 3 (Defaulted debtGroup=3/4, score 403-450) and generate 1,000 policy-compliant loans scored via real credit_scoring_api (/predict)');
    console.log('  - Generate contracts, investments, investor_acceptances, auto_invest_executions, secondary transfers/exits, reschedule requests/addenda, investor settlements, overdue_ledger, credit_score_history, platform_fee_transactions, financial_movements, payments');
    console.log('  - Backfill Fabric workflow events for 100% of borrowers with loans and investors with investments (--blockchain-backfill / --backfill-ai run standalone)');
    return;
  }

  if (mode === 'apply' || mode === 'backfill-ai') {
    await assertCreditScoringReady(aiBaseUrl);
  }

  const connection = await mongoose.createConnection(uri, {
    dbName,
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();

  try {
    const db = connection.db;
    if (mode === 'blockchain-backfill') {
      const stats = await backfillBlockchainForAllUsers(db);
      console.info(`Blockchain backfill complete: borrowers=${stats.borrowersCovered}, investors=${stats.investorsCovered}, eventsSent=${stats.eventsSent}`);
      return;
    }
    if (mode === 'backfill-ai') {
      const stats = await backfillMissingAiScores(db, { aiBaseUrl, apiKey: aiApiKey, now });
      console.info(
        `AI scoring backfill complete in ${(stats.elapsedMs / 1000).toFixed(2)}s: scored=${stats.scored}, fixedHomeOwnership=${stats.fixedHomeOwnership}, fixedLoanIntent=${stats.fixedLoanIntent}`,
      );
      return;
    }
    const usersCol = db.collection('users');
    const existingHistCount = await usersCol.countDocuments({ seedSource: SEED_SOURCE });
    if (existingHistCount > 0) {
      console.info(`Production history seed (${SEED_SOURCE}) already applied (${existingHistCount} users). Skipping.`);
      return;
    }

    const existingUsers = await usersCol.find({ deletedAt: null }).toArray();
    const existingApproved = existingUsers.filter((u) => u.ekycStatus === 'APPROVED').length;
    const existingUnapproved = existingUsers.length - existingApproved;

    const neededTotal = Math.max(0, TARGET_TOTAL_USERS - existingUsers.length);
    const existingBorrowers = existingUsers.filter((u) => u.primaryRole === 'BORROWER').length;
    const existingInvestors = existingUsers.filter((u) => u.primaryRole === 'INVESTOR').length;
    const countBorrowers = Math.max(0, 130 - existingBorrowers);
    const countInvestors = Math.max(0, neededTotal - countBorrowers);
    const neededApproved = Math.max(0, TARGET_APPROVED_EKYC - existingApproved);
    const unapprovedNew = Math.max(0, (countBorrowers + countInvestors) - neededApproved);

    const rand = createPrng(20251001);
    const existingPhones = existingUsers.map((u) => u.phoneNumber).filter(Boolean);
    const existingEmails = existingUsers.map((u) => u.email).filter(Boolean);
    const existingEkycCccd = (await db.collection('ekyc_profiles').find({}, { projection: { citizenIdHash: 1 } }).toArray()).map((e) => e.citizenIdHash).filter(Boolean);

    const newUsers = buildNewUsers(
      rand,
      countBorrowers,
      countInvestors,
      unapprovedNew,
      existingPhones,
      existingEmails,
      existingEkycCccd,
      now,
    );

    const passwordPlain = process.env.SEED_CUSTOMER_PASSWORD || 'TestClient123@';
    const smartOtpKey = process.env.SMART_OTP_ENCRYPTION_KEY;
    if (!smartOtpKey) {
      throw new Error('SMART_OTP_ENCRYPTION_KEY is required in backend/.env');
    }
    const sharedPasswordHash = hashPbkdf2(passwordPlain);
    const sharedPinHash = hashPbkdf2('123456');

    const userDocs = [];
    const credDocs = [];
    const ekycDocs = [];
    const borrowerDocs = [];
    const investorDocs = [];

    for (const u of newUsers) {
      userDocs.push({
        id: u.id,
        username: u.username,
        phoneNumber: u.phone,
        email: u.email,
        fullName: u.fullName,
        dateOfBirth: u.dateOfBirth,
        gender: u.gender,
        status: 'ACTIVE',
        primaryRole: u.role,
        roles: [u.role],
        phoneVerified: true,
        emailVerified: true,
        enabled: true,
        ekycStatus: u.ekycStatus,
        transactionPinHash: sharedPinHash,
        transactionPinFailedAttempts: 0,
        transactionPinLockedUntil: null,
        firebaseUid: null,
        keycloakUserId: null,
        lastLoginAt: u.lastLoginAt,
        version: 0,
        securityVersion: 0,
        deletedAt: null,
        createdAt: u.createdAt,
        updatedAt: u.lastLoginAt,
        seedSource: SEED_SOURCE,
        seedComplete: true,
      });

      credDocs.push({
        userId: u.id,
        passwordHash: sharedPasswordHash,
        createdAt: u.createdAt,
        updatedAt: u.createdAt,
      });

      ekycDocs.push({
        id: stableId('ekyc', u.id),
        publicId: stableId('ekyc', u.id),
        userId: u.id,
        provider: 'VNPT_EKYC_SANDBOX',
        providerSessionId: `seed-hist-ekyc-${u.id}`,
        providerReferenceId: `ref-hist-${u.index.toString().padStart(4, '0')}`,
        status: u.ekycStatus,
        documentType: 'CCCD',
        citizenIdMasked: u.citizenIdMasked,
        citizenIdHash: u.citizenIdHash,
        fullName: u.fullName.toUpperCase(),
        dateOfBirth: u.dateOfBirth,
        gender: u.gender === 'MALE' ? 'Nam' : 'Nữ',
        nationality: 'Việt Nam',
        permanentAddress: u.address,
        currentAddress: u.address,
        issueDate: new Date('2022-05-18T00:00:00.000Z'),
        issuePlace: 'Cục Cảnh sát QLHC về TTXH',
        expiryDate: new Date('2035-05-18T00:00:00.000Z'),
        livenessResult: true,
        faceMatchScore: decExact(96.4 + rand() * 3.1, 2),
        rejectionCode: u.ekycStatus === 'REJECTED' ? 'FACE_MISMATCH' : null,
        rejectionReason: u.ekycStatus === 'REJECTED' ? 'Ảnh chân dung không khớp với ảnh trên CCCD.' : null,
        updateRequestReason: u.ekycStatus === 'NEEDS_UPDATE' ? 'Ảnh mặt sau CCCD bị lóa sáng, vui lòng chụp lại.' : null,
        submittedAt: u.createdAt,
        reviewedAt: ['APPROVED', 'NEEDS_UPDATE', 'REJECTED'].includes(u.ekycStatus) ? addDays(u.createdAt, 0.25) : null,
        approvedAt: u.ekycStatus === 'APPROVED' ? addDays(u.createdAt, 0.25) : null,
        consentAcceptedAt: u.createdAt,
        reviewerId: null,
        expiredAt: null,
        retryCount: 0,
        version: 0,
        createdAt: u.createdAt,
        updatedAt: u.createdAt,
      });

      if (u.role === 'BORROWER') {
        borrowerDocs.push({
          id: stableId('bor', u.id),
          userId: u.id,
          identityCardNumber: u.citizenIdMasked,
          employmentStatus: u.employmentStatus,
          employerName: u.employerName,
          monthlyIncome: dec(u.monthlyIncome),
          homeOwnership: u.homeOwnership,
          employmentLengthYears: u.employmentLengthYears,
          hasPriorDefault: false,
          creditHistoryLengthYears: Math.max(1, u.employmentLengthYears),
          creditScore: u.creditScore,
          creditScoreUpdatedAt: u.createdAt,
          debtGroup: u.debtGroup,
          createdAt: u.createdAt,
          updatedAt: u.createdAt,
        });
      } else {
        investorDocs.push({
          id: stableId('invp', u.id),
          userId: u.id,
          bankAccount: `****${u.bankAccountSuffix}`,
          bankName: u.bankName,
          bankVerifiedAt: u.ekycStatus === 'APPROVED' ? addDays(u.createdAt, 0.3) : null,
          riskTolerance: u.riskTolerance,
          investmentTier: u.investmentTier,
          riskAssessmentAt: u.createdAt,
          createdAt: u.createdAt,
          updatedAt: u.createdAt,
        });
      }
    }

    renderProgress('Phase 1/5 Users     ', 0, 5);
    await insertManyChunked(usersCol, userDocs);
    renderProgress('Phase 1/5 Users     ', 1, 5);
    await insertManyChunked(db.collection('development_credentials'), credDocs);
    renderProgress('Phase 1/5 Users     ', 2, 5);
    await insertManyChunked(db.collection('ekyc_profiles'), ekycDocs);
    renderProgress('Phase 1/5 Users     ', 3, 5);
    await insertManyChunked(db.collection('borrower_profiles'), borrowerDocs);
    renderProgress('Phase 1/5 Users     ', 4, 5);
    await insertManyChunked(db.collection('investor_profiles'), investorDocs);
    renderProgress('Phase 1/5 Users     ', 5, 5);

    const allUsers = [...existingUsers, ...userDocs];
    const isCleanDemoUser = (u) =>
      u.seedSource === 'pera-dev-canonical-users-v1' ||
      ['+84900000001', '+84900000002'].includes(u.phoneNumber) ||
      ['borrower@p2p.local', 'investor@p2p.local'].includes(u.email);
    const approvedBorrowers = allUsers.filter(
      (u) => u.primaryRole === 'BORROWER' && u.ekycStatus === 'APPROVED' && !isCleanDemoUser(u),
    );
    const approvedInvestors = allUsers.filter(
      (u) => u.primaryRole === 'INVESTOR' && u.ekycStatus === 'APPROVED' && !isCleanDemoUser(u),
    );

    // Backfill registration_jobs, smart_otp_credentials, fineract_clients, savings_accounts across all 200 users
    const existingRegUserIds = new Set(
      (await db.collection('registration_jobs').find({}, { projection: { userId: 1 } }).toArray()).map((d) => d.userId),
    );
    const existingOtpUserIds = new Set(
      (await db.collection('smart_otp_credentials').find({}, { projection: { userId: 1 } }).toArray()).map((d) => d.userId),
    );
    const existingFineractClientUserIds = new Set(
      (await db.collection('fineract_clients').find({}, { projection: { userId: 1 } }).toArray()).map((d) => d.userId),
    );
    const existingSavingsUserIds = new Set(
      (await db.collection('savings_accounts').find({ bankCode: 'HDB_SIM' }, { projection: { userId: 1 } }).toArray()).map((d) => d.userId),
    );
    const existingAutoInvestors = new Set(
      (await db.collection('auto_invest_configs').find({}, { projection: { investorId: 1 } }).toArray()).map((d) => d.investorId),
    );

    const regJobDocs = [];
    const smartOtpDocs = [];
    const fineractClientDocs = [];
    const savingsAccountDocs = [];
    for (let i = 0; i < allUsers.length; i += 1) {
      const u = allUsers[i];
      const regAt = u.createdAt instanceof Date ? u.createdAt : new Date(u.createdAt || now);
      const simClientId = `dev-fineract-${u.id}`;
      const simSavingsId = `dev-savings-${u.id}`;
      if (!existingRegUserIds.has(u.id)) {
        regJobDocs.push({
          id: stableId('job', u.id),
          correlationId: stableId('corr', u.id),
          idempotencyKey: `reg-hist:${u.id}`,
          userId: u.id,
          status: 'COMPLETED',
          keycloakUserId: u.keycloakUserId ?? null,
          fineractClientId: simClientId,
          fineractSavingsAccountId: simSavingsId,
          attemptCount: 1,
          lastErrorCode: null,
          compensationRequired: false,
          createdAt: regAt,
          updatedAt: regAt,
        });
      }
      if (!existingOtpUserIds.has(u.id)) {
        smartOtpDocs.push({
          id: stableId('sotp', u.id),
          userId: u.id,
          secretEncrypted: encryptAes256Gcm(generateTotpSecret(), smartOtpKey),
          digits: 6,
          period: 30,
          algorithm: 'SHA1',
          status: 'ACTIVE',
          activatedAt: addDays(regAt, 0.5),
          lastVerifiedAt: clampDate(addDays(regAt, 5 + Math.floor(rand() * 25)), now),
          failedAttempts: 0,
          lastUsedTimeStep: null,
          lockedUntil: null,
          createdAt: regAt,
          updatedAt: regAt,
        });
      }
      if (!existingFineractClientUserIds.has(u.id)) {
        fineractClientDocs.push({
          id: stableId('fcli', u.id),
          userId: u.id,
          clientId: simClientId,
          accountNo: `DEV-${u.id.slice(4, 12)}`,
          externalId: u.id,
          officeId: 1,
          status: 'ACTIVE',
          activatedAt: regAt,
          syncStatus: 'SYNCED',
          lastSyncedAt: now,
          createdAt: regAt,
          updatedAt: now,
        });
      }
      if (!existingSavingsUserIds.has(u.id)) {
        savingsAccountDocs.push({
          id: stableId('sacc', u.id),
          userId: u.id,
          fineractClientId: simClientId,
          fineractSavingsAccountId: simSavingsId,
          fineractProductId: 'dev-hdbp-vnd',
          savingsProductId: 'dev-hdbp-vnd',
          accountNo: `0000${String(i + 1).padStart(4, '0')}`,
          status: 'ACTIVE',
          activatedAt: regAt,
          bankCode: 'HDB_SIM',
          bankName: 'HD Bank',
          currency: 'VND',
          provider: 'FINERACT_SIMULATION',
          isDefault: true,
          linkedAt: regAt,
          lastSyncedAt: now,
          createdAt: regAt,
          updatedAt: now,
        });
      }
    }
    renderProgress('Phase 2/5 Profiles  ', 0, 5);
    await insertManyChunked(db.collection('registration_jobs'), regJobDocs);
    renderProgress('Phase 2/5 Profiles  ', 1, 5);
    await insertManyChunked(db.collection('smart_otp_credentials'), smartOtpDocs);
    renderProgress('Phase 2/5 Profiles  ', 2, 5);
    await insertManyChunked(db.collection('fineract_clients'), fineractClientDocs);
    renderProgress('Phase 2/5 Profiles  ', 3, 5);
    await insertManyChunked(db.collection('savings_accounts'), savingsAccountDocs);
    renderProgress('Phase 2/5 Profiles  ', 4, 5);

    // Auto-invest configs for 47 approved investors
    const autoInvestConfigs = [];
    let autoCount = 0;
    for (const invUser of approvedInvestors) {
      if (existingAutoInvestors.has(invUser.id) || autoCount >= 47) continue;
      autoCount += 1;
      const cfgStatus = autoCount <= 35 ? 'ACTIVE' : (autoCount <= 43 ? 'PAUSED' : 'CANCELLED');
      const totalBudget = (150 + Math.floor(rand() * 850)) * 1_000_000;
      const activePrincipal = cfgStatus === 'CANCELLED' ? 0 : totalBudget;
      const eligibleAmount = 0;
      const signedAt = addDays(new Date(invUser.createdAt || HISTORY_START), 2);
      autoInvestConfigs.push({
        id: stableId('autocfg', invUser.id),
        mandateCode: stableRefCode('AUT', invUser.id),
        investorId: invUser.id,
        status: cfgStatus,
        totalBudget: dec(totalBudget),
        eligibleAmount: dec(eligibleAmount),
        activePrincipal: dec(activePrincipal),
        reservedAmount: dec(0),
        perLoanAmount: dec((5 + Math.floor(rand() * 20)) * 1_000_000),
        perBorrowerLimit: dec(50_000_000),
        minInterestRate: decExact(10.5 + rand() * 2, 2),
        maxInterestRate: decExact(18.5 + rand() * 3.5, 2),
        termRanges: [{ minMonths: 3, maxMonths: rand() < 0.5 ? 12 : 24 }],
        riskLevels: rand() < 0.4 ? ['LOW', 'MEDIUM'] : (rand() < 0.7 ? ['LOW'] : ['LOW', 'MEDIUM', 'HIGH']),
        loanProductIds: [1, 2],
        autoReinvest: rand() < 0.75,
        mandateDocumentHash: sha256Hex(`mandate:${invUser.id}`),
        signedAt: clampDate(signedAt, now),
        mandateVersion: 1,
        configVersion: 1,
        pausedAt: cfgStatus === 'PAUSED' ? addDays(now, -7) : null,
        cancelledAt: cfgStatus === 'CANCELLED' ? addDays(now, -14) : null,
        lastMatchedAt: cfgStatus === 'ACTIVE' ? addDays(now, -Math.floor(rand() * 10)) : null,
        appliedTopUpTransactionIds: [],
        createdAt: clampDate(signedAt, now),
        updatedAt: now,
      });
    }
    await insertManyChunked(db.collection('auto_invest_configs'), autoInvestConfigs);
    renderProgress('Phase 2/5 Profiles  ', 5, 5);

    const activeAutoConfigs = autoInvestConfigs.filter((c) => c.status === 'ACTIVE');

    // Normalize existing servicing loans so loanWatch coverage is 100% fresh
    await db.collection('loans').updateMany(
      { status: { $in: ['ACTIVE', 'OVERDUE'] } },
      [
        {
          $set: {
            servicingScheduleAvailable: true,
            servicingScheduleSyncedAt: now,
            fineractLoanId: { $ifNull: ['$fineractLoanId', { $concat: ['sim-fin-', '$id'] }] },
          },
        },
      ],
    );

    // Build 1,000 policy-compliant loans over 1 year (2025-10-01 -> now) partitioned by borrower cohort:
    //   Cohort 3 (severeDelinquencyBorrowers): 35 DEFAULTED (dpd 95..240 -> debtGroup 3..4, downgraded to POOR 403..450) + early SETTLED + REJECTED
    //   Cohort 2 (mildOverdueBorrowers):       45 OVERDUE_LATE (dpd 10..85 -> debtGroup 2) + SETTLED/REJECTED/CANCELLED
    //   Cohort 1 (primeBorrowers, debtGroup 1): 25 REVIEW + 40 FUNDING + 20 FUNDED + 20 RESCHEDULED + 180 ACTIVE + SETTLED/REJECTED/CANCELLED
    const borrowerProfilesMap = new Map(
      (await db.collection('borrower_profiles').find({}).toArray()).map((p) => {
        const clone = { ...p, _originalCreditScore: p.creditScore };
        return [p.userId, clone];
      }),
    );

    const existingOpenLoans = await db.collection('loans')
      .find({ status: { $in: [...OPEN_CAPACITY_STATUSES] } })
      .project({ id: 1, borrowerId: 1, status: 1, applicationStep: 1, amount: 1, outstandingPrincipal: 1 })
      .toArray();
    const initialOpenExposure = new Map();
    const initialOpenCount = new Map();
    const existingOpenBorrowerIds = new Set();
    for (const l of existingOpenLoans) {
      if (isDraftOrSignatureLoan(l)) continue;
      existingOpenBorrowerIds.add(l.borrowerId);
      const amt = ['ACTIVE', 'OVERDUE'].includes(l.status)
        ? toNum(l.outstandingPrincipal ?? l.amount, 0)
        : toNum(l.amount, 0);
      initialOpenExposure.set(l.borrowerId, (initialOpenExposure.get(l.borrowerId) ?? 0) + amt);
      initialOpenCount.set(l.borrowerId, (initialOpenCount.get(l.borrowerId) ?? 0) + 1);
    }

    const openExposureByBorrower = new Map(initialOpenExposure);
    const openCountByBorrower = new Map(initialOpenCount);
    const cohortPlan = buildCohortPlan(approvedBorrowers, borrowerProfilesMap, existingOpenBorrowerIds, rand);
    const { primeBorrowers, mildOverdueBorrowers, severeDelinquencyBorrowers, severeIds, mildIds } = cohortPlan;

    // Ensure Cohort 1 & 2 start clean (debtGroup=1 before overdue assignment)
    const cleanInitIds = [...primeBorrowers, ...mildOverdueBorrowers].map((b) => b.id);
    if (cleanInitIds.length > 0) {
      await db.collection('borrower_profiles').updateMany(
        { userId: { $in: cleanInitIds } },
        { $set: { debtGroup: 1, hasPriorDefault: false, updatedAt: now } },
      );
      for (const bid of cleanInitIds) {
        const p = borrowerProfilesMap.get(bid);
        if (p) { p.debtGroup = 1; p.hasPriorDefault = false; }
      }
    }

    const loanPlan = buildOrderedLoanPlan();
    const TOTAL_LOANS = loanPlan.length;
    const loans = [];
    const contracts = [];
    const investments = [];
    const acceptances = [];
    const autoExecs = [];
    const feeTxs = [];
    const movements = [];
    const payments = [];
    const overdueLedgers = [];
    const creditHistory = [];
    const rescheduleRequests = [];
    const rescheduleAddenda = [];
    const exitRequests = [];
    const transfers = [];
    const buyerInvestments = [];
    const settlementRequests = [];
    const cohort3MaxDpd = new Map();
    const cohort2MaxDpd = new Map();
    const earliestDefaultCreatedAtByBorrower = new Map();
    const blockchainSampleContexts = [];
    const pickedSampleCats = new Set();
    const catCounters = Object.create(null);

    const pickBorrowerWithCapacity = (pool, isOpenLoan) => {
      if (!isOpenLoan) {
        return pool[Math.floor(rand() * pool.length)];
      }
      const getEligible = (minRemaining) => pool.filter((b) => {
        const prof = borrowerProfilesMap.get(b.id);
        const band = getCreditBand(prof?._originalCreditScore ?? b.creditScore);
        const usedExp = openExposureByBorrower.get(b.id) ?? 0;
        const usedCnt = openCountByBorrower.get(b.id) ?? 0;
        return usedCnt < band.maxConcurrentLoans && (band.totalBorrowingLimit - usedExp) >= minRemaining;
      });
      let eligible = getEligible(5_000_000);
      if (eligible.length === 0) eligible = getEligible(1_000_000);
      if (eligible.length === 0) {
        throw new Error(`No eligible borrower left with open capacity in pool of ${pool.length}`);
      }
      // Prefer candidates with more remaining concurrent slots + random jitter so capacity spreads evenly
      eligible.sort((a, b) => {
        const pa = borrowerProfilesMap.get(a.id);
        const pb = borrowerProfilesMap.get(b.id);
        const ba = getCreditBand(pa?._originalCreditScore ?? a.creditScore);
        const bb = getCreditBand(pb?._originalCreditScore ?? b.creditScore);
        const sa = (ba.maxConcurrentLoans - (openCountByBorrower.get(a.id) ?? 0)) + rand() * 1.5;
        const sb = (bb.maxConcurrentLoans - (openCountByBorrower.get(b.id) ?? 0)) + rand() * 1.5;
        return sb - sa;
      });
      const topSlice = eligible.slice(0, Math.min(8, eligible.length));
      return topSlice[Math.floor(rand() * topSlice.length)];
    };

    const fullSpanMs = now.getTime() - HISTORY_START.getTime();
    let investorCursor = 0;
    let autoCursor = 0;

    renderProgress('Phase 3/5 Loans Gen ', 0, TOTAL_LOANS);
    for (let i = 0; i < TOTAL_LOANS; i += 1) {
      if ((i + 1) % 100 === 0 || i + 1 === TOTAL_LOANS) {
        renderProgress('Phase 3/5 Loans Gen ', i + 1, TOTAL_LOANS);
      }
      const category = loanPlan[i];
      const catIndex = catCounters[category] ?? 0;
      catCounters[category] = catIndex + 1;

      const isOpenCategory = ['DEFAULTED', 'OVERDUE_LATE', 'REVIEW', 'FUNDING', 'FUNDED', 'RESCHEDULED', 'ACTIVE'].includes(category);
      let pool;
      if (category === 'DEFAULTED') {
        pool = severeDelinquencyBorrowers;
      } else if (category === 'OVERDUE_LATE') {
        pool = mildOverdueBorrowers;
      } else if (isOpenCategory) {
        pool = primeBorrowers;
      } else if (category === 'SETTLED_NORMAL' || category === 'REJECTED') {
        // Closed historical loans can come from any cohort (Cohort 3 settled loans dated before their earliest default)
        pool = approvedBorrowers.filter((b) => {
          const prof = borrowerProfilesMap.get(b.id);
          return getCreditBand(prof?._originalCreditScore ?? b.creditScore).maxLoanAmount > 0;
        });
      } else {
        pool = [...primeBorrowers, ...mildOverdueBorrowers];
      }

      const borrower = pickBorrowerWithCapacity(pool, isOpenCategory);
      const loanId = stableId('loan', `hist-loan-${i}`);
      const refCode = stableRefCode('LN', loanId);

      const termMonths = [3, 6, 9, 12, 18, 24][Math.floor(rand() * 6)];
      const borrowerProfile = borrowerProfilesMap.get(borrower.id);
      const borrowerOrigScore = borrowerProfile?._originalCreditScore ?? borrower.creditScore ?? 550;
      const borrowerBand = getCreditBand(borrowerOrigScore);
      const borrowerMonthlyIncome = toNum(borrowerProfile?.monthlyIncome, 0);
      const maxAnnualLoanCap = borrowerMonthlyIncome > 0
        ? Math.max(1_000_000, Math.floor((borrowerMonthlyIncome * 12 * 0.95) / 1_000_000) * 1_000_000)
        : 120_000_000;

      const usedExp = openExposureByBorrower.get(borrower.id) ?? 0;
      const usedCnt = openCountByBorrower.get(borrower.id) ?? 0;
      const remainingCap = Math.max(0, borrowerBand.totalBorrowingLimit - usedExp);
      const hardCap = Math.min(
        borrowerBand.maxLoanAmount,
        maxAnnualLoanCap,
        120_000_000,
        isOpenCategory ? remainingCap : borrowerBand.maxLoanAmount,
      );
      const slotsLeft = Math.max(1, borrowerBand.maxConcurrentLoans - usedCnt);
      let softCap = hardCap;
      if (isOpenCategory && slotsLeft > 1 && rand() < 0.8) {
        const fairShare = Math.floor((remainingCap / slotsLeft) * 1.35 / 1_000_000) * 1_000_000;
        softCap = Math.max(Math.min(hardCap, 15_000_000), Math.min(hardCap, fairShare));
      }
      const minLoanAmt = Math.min(5_000_000, softCap);
      const minM = Math.max(1, Math.floor(minLoanAmt / 1_000_000));
      const maxM = Math.max(minM, Math.floor(softCap / 1_000_000));
      const amount = (minM + Math.floor(rand() * (maxM - minM + 1))) * 1_000_000;

      if (isOpenCategory) {
        openExposureByBorrower.set(borrower.id, usedExp + amount);
        openCountByBorrower.set(borrower.id, usedCnt + 1);
      }

      const annualInterestRate = Number((10.8 + Math.floor(rand() * 19) * 0.45).toFixed(2));
      const monthlyRate = annualInterestRate / 12;
      const loanProductId = termMonths <= 6 ? 1 : 2;
      const repaymentType = termMonths === 3 && rand() < 0.25 ? 'BULLET' : 'INSTALLMENT';
      const purposeObj = PURPOSES[Math.floor(rand() * PURPOSES.length)];

      // Assign realistic dates according to lifecycle category
      let createdAt;
      if (category === 'SETTLED_NORMAL' || category === 'SETTLED_EARLY') {
        // For Cohort 3, ensure historical SETTLED loan finished strictly before earliest default
        const earliestDef = earliestDefaultCreatedAtByBorrower.get(borrower.id);
        const defaultCutoff = earliestDef ? earliestDef.getTime() - 40 * DAY_MS : now.getTime() - 45 * DAY_MS;
        const minOrigin = Math.min(defaultCutoff - 30 * DAY_MS, Math.max(HISTORY_START.getTime(), new Date(borrower.createdAt || HISTORY_START).getTime()));
        const maxOrigin = Math.max(minOrigin + DAY_MS, defaultCutoff - 35 * DAY_MS);
        createdAt = new Date(minOrigin + Math.floor(rand() * Math.max(DAY_MS, maxOrigin - minOrigin)));
      } else if (category === 'FUNDING' || category === 'FUNDED' || category === 'REVIEW') {
        // Originated recently (last 18 days)
        createdAt = addDays(now, -(1 + Math.floor(rand() * 17)));
      } else if (category === 'DEFAULTED') {
        const minOrigin = Math.max(HISTORY_START.getTime(), new Date(borrower.createdAt || HISTORY_START).getTime());
        const maxOrigin = now.getTime() - 140 * DAY_MS;
        createdAt = new Date(minOrigin + Math.floor(rand() * Math.max(DAY_MS, maxOrigin - minOrigin)));
        const prevDef = earliestDefaultCreatedAtByBorrower.get(borrower.id);
        if (!prevDef || createdAt < prevDef) earliestDefaultCreatedAtByBorrower.set(borrower.id, createdAt);
      } else if (category === 'REJECTED' && severeIds.has(borrower.id) && earliestDefaultCreatedAtByBorrower.has(borrower.id)) {
        // Post-default rejected attempt
        const minOrigin = earliestDefaultCreatedAtByBorrower.get(borrower.id).getTime() + 95 * DAY_MS;
        const maxOrigin = now.getTime() - DAY_MS;
        createdAt = new Date(Math.min(maxOrigin, minOrigin) + Math.floor(rand() * Math.max(DAY_MS, maxOrigin - Math.min(maxOrigin, minOrigin))));
      } else {
        // ACTIVE, OVERDUE_LATE, RESCHEDULED, REJECTED, CANCELLED spread across the full 1-year window with higher weight recently
        const minOrigin = Math.max(HISTORY_START.getTime(), new Date(borrower.createdAt || HISTORY_START).getTime());
        const span = Math.max(3 * DAY_MS, now.getTime() - minOrigin - 3 * DAY_MS);
        const w = Math.pow(rand(), 0.72);
        createdAt = new Date(minOrigin + Math.floor(w * span));
      }

      const isDisbursed = ['SETTLED_NORMAL', 'SETTLED_EARLY', 'ACTIVE', 'OVERDUE_LATE', 'DEFAULTED', 'RESCHEDULED'].includes(category);
      const isFundedStage = isDisbursed || category === 'FUNDED';
      const hasPartialFunding = category === 'FUNDING';
      const fundedAmount = isFundedStage
        ? amount
        : (hasPartialFunding ? Math.max(1_000_000, Math.round((amount * (0.2 + rand() * 0.65)) / 1_000_000) * 1_000_000) : 0);

      const disbursedAt = isDisbursed ? clampDate(addDays(createdAt, 2 + Math.floor(rand() * 3)), addDays(now, -2)) : null;
      const fundingStartedAt = (isFundedStage || hasPartialFunding || category === 'CANCELLED') ? addDays(createdAt, 1) : null;
      const fundedAt = isFundedStage ? clampDate(addDays(createdAt, 1 + Math.floor(rand() * 2)), now) : null;
      const feeAmount = Math.round(amount * 0.015);
      const netDisbursement = amount - feeAmount;

      // Determine status, applicationStep, repayment & outstanding principal
      let status;
      let applicationStep = null;
      let repaymentStatus = null;
      let overdueType = null;
      let overdueDays = 0;
      let rescheduleCount = 0;
      let settledAt = null;
      let defaultedAt = null;
      let nextInstallmentDueAt = null;
      let decisionOutcome = 'APPROVED';
      let cancellationReason = null;

      if (category === 'SETTLED_NORMAL' || category === 'SETTLED_EARLY') {
        status = 'COMPLETED';
        repaymentStatus = 'SETTLED';
        const minSettle = addDays(disbursedAt, 32);
        const earliestDef = severeIds.has(borrower.id) ? earliestDefaultCreatedAtByBorrower.get(borrower.id) : null;
        const maxSettle = earliestDef ? Math.min(now.getTime() - DAY_MS, earliestDef.getTime() - DAY_MS) : now.getTime() - DAY_MS;
        settledAt = new Date(Math.min(maxSettle, minSettle.getTime()) + Math.floor(rand() * Math.max(DAY_MS, maxSettle - minSettle.getTime())));
      } else if (category === 'ACTIVE') {
        status = 'ACTIVE';
        repaymentStatus = 'CURRENT';
        nextInstallmentDueAt = catIndex < 35
          ? addDays(now, 1 + (catIndex % 2)) // 35 loans due soon within 1-2 days!
          : addDays(now, 5 + Math.floor(rand() * 24));
      } else if (category === 'OVERDUE_LATE') {
        status = 'OVERDUE';
        repaymentStatus = 'OVERDUE';
        overdueType = 'INSTALLMENT_OVERDUE';
        overdueDays = 10 + Math.floor(rand() * 76); // 10..85 days -> strictly debtGroup = 2
        nextInstallmentDueAt = addDays(now, -overdueDays);
        cohort2MaxDpd.set(borrower.id, Math.max(cohort2MaxDpd.get(borrower.id) ?? 0, overdueDays));
      } else if (category === 'DEFAULTED') {
        status = 'OVERDUE';
        repaymentStatus = 'DEFAULTED';
        overdueType = 'DEFAULTED';
        overdueDays = 95 + Math.floor(rand() * 145); // 95..239 days -> debtGroup 3..4
        defaultedAt = addDays(now, -Math.max(5, overdueDays - 90));
        nextInstallmentDueAt = addDays(now, -overdueDays);
        cohort3MaxDpd.set(borrower.id, Math.max(cohort3MaxDpd.get(borrower.id) ?? 0, overdueDays));
      } else if (category === 'RESCHEDULED') {
        status = 'ACTIVE';
        repaymentStatus = 'CURRENT';
        rescheduleCount = rand() < 0.8 ? 1 : 2;
        nextInstallmentDueAt = addDays(now, 10 + Math.floor(rand() * 25));
      } else if (category === 'FUNDING') {
        status = 'FUNDING';
      } else if (category === 'FUNDED') {
        status = 'FUNDED';
      } else if (category === 'REVIEW') {
        status = 'APPLICATION';
        applicationStep = 'REVIEW';
        decisionOutcome = 'PENDING';
      } else if (category === 'REJECTED') {
        status = 'STOPPED';
        decisionOutcome = 'REJECTED';
      } else {
        status = 'STOPPED';
        cancellationReason = rand() < 0.7 ? 'FUNDING_EXPIRED' : 'ADMIN_CANCELLED';
      }

      // Generate payments & track exact remaining principal for disbursed loans
      let remainingPrincipal = amount;
      let firstPayment = null;
      const loanInvestments = [];

      // Split fundedAmount across 1..4 approved investors (primary investments)
      if (fundedAmount > 0) {
        const splitCount = fundedAmount >= 20_000_000 ? (1 + Math.floor(rand() * 3)) : 1;
        let left = fundedAmount;
        for (let s = 0; s < splitCount; s += 1) {
          const isLastSplit = s === splitCount - 1;
          const partAmount = isLastSplit
            ? left
            : Math.max(1_000_000, Math.min(left - (splitCount - 1 - s) * 1_000_000, Math.round((left / (splitCount - s)) / 1_000_000) * 1_000_000));
          left -= partAmount;

          const useAuto = activeAutoConfigs.length > 0 && rand() < 0.36;
          const autoCfg = useAuto ? activeAutoConfigs[autoCursor++ % activeAutoConfigs.length] : null;
          const invUserId = autoCfg ? autoCfg.investorId : approvedInvestors[investorCursor++ % approvedInvestors.length].id;
          const invId = stableId('inv', `${loanId}-${s}`);
          const acceptId = stableId('accept', invId);
          const invCreatedAt = addDays(fundingStartedAt || createdAt, 0.2 + s * 0.15);
          const invStatus = status === 'COMPLETED'
            ? 'COMPLETED'
            : (isDisbursed || status === 'FUNDED' ? 'ACTIVE' : 'CONFIRMED');

          const invDoc = {
            id: invId,
            referenceCode: stableRefCode('IV', invId),
            investorId: invUserId,
            loanId,
            amount: dec(partAmount),
            fundedShareRatio: decExact(partAmount / amount, 6),
            fundingPath: 'CUSTODY',
            origin: useAuto ? 'AUTO_INVEST' : 'MANUAL',
            authorizationMethod: useAuto ? 'AUTO_INVEST_MANDATE' : 'SMART_OTP',
            status: invStatus,
            transferOriginId: null,
            transferredPrincipal: dec(0),
            refundedAmount: dec(0),
            principalReturned: dec(0),
            interestReceived: dec(0),
            earlySettlementCompensationReceived: dec(0),
            totalReceived: dec(0),
            loanOfferVersion: 1,
            ownershipEffectiveAt: fundedAt || invCreatedAt,
            signedAt: invCreatedAt,
            acceptedAt: invCreatedAt,
            fundingIdempotencyKey: `fund-hist:${invId}`,
            currency: 'VND',
            createdAt: invCreatedAt,
            updatedAt: now,
          };
          investments.push(invDoc);
          loanInvestments.push({ doc: invDoc, amountNum: partAmount });

          acceptances.push({
            id: acceptId,
            investmentId: invId,
            investorId: invUserId,
            loanId,
            amount: dec(partAmount),
            loanOfferId: stableId('offer', loanId),
            loanOfferVersion: 1,
            loanOfferHash: sha256Hex(`offer:${loanId}`),
            acceptedAt: invCreatedAt,
            signedAt: invCreatedAt,
            acceptanceHash: sha256Hex(`accept:${invId}:${partAmount}`),
            verificationMethod: useAuto ? 'AUTO_INVEST_MANDATE' : 'SMART_OTP',
            signatureMethod: rand() < 0.7 ? 'HANDWRITTEN' : 'SMART_CA',
            createdAt: invCreatedAt,
            updatedAt: invCreatedAt,
          });

          if (autoCfg) {
            autoExecs.push({
              id: stableId('autoexec', invId),
              configId: autoCfg.id,
              configVersion: 1,
              investorId: invUserId,
              loanId,
              borrowerId: borrower.id,
              amount: dec(partAmount),
              status: 'COMPLETED',
              idempotencyKey: `autoexec-hist:${invId}`,
              createdAt: invCreatedAt,
              updatedAt: invCreatedAt,
            });
          }
        }
      }

      if (isDisbursed && disbursedAt) {
        // Fee + Disbursement ledgers
        feeTxs.push({
          id: stableId('plfee', loanId),
          loanId,
          borrowerId: borrower.id,
          fineractLoanId: `sim-fin-${loanId}`,
          grossPrincipal: dec(amount),
          feeAmount: dec(feeAmount),
          netDisbursement: dec(netDisbursement),
          platformAccountId: 'PLATFORM_FEE_ACC',
          status: 'POSTED',
          postedAt: disbursedAt,
          idempotencyKey: `plfee-hist:${loanId}`,
          createdAt: disbursedAt,
          updatedAt: disbursedAt,
        });

        movements.push({
          id: stableId('movement', `disb-${loanId}`),
          type: 'BORROWER_DISBURSEMENT',
          loanId,
          fromSavingsAccountId: 'CUSTODY_ESCROW',
          toSavingsAccountId: `SAV_${borrower.id}`,
          amount: dec(netDisbursement),
          currency: 'VND',
          idempotencyKey: `disb-hist:${loanId}`,
          status: 'COMPLETED',
          completedAt: disbursedAt,
          createdAt: disbursedAt,
          updatedAt: disbursedAt,
        });

        // Generate repayments
        const elapsedMonths = Math.max(
          1,
          Math.floor(((settledAt || now).getTime() - disbursedAt.getTime()) / (30 * DAY_MS)),
        );
        const installmentCount = category === 'SETTLED_NORMAL'
          ? termMonths
          : category === 'SETTLED_EARLY'
            ? Math.max(2, Math.min(termMonths - 1, Math.floor(termMonths * (0.4 + rand() * 0.4))))
            : Math.min(termMonths - 1, Math.max(1, elapsedMonths));

        const monthlyPrincipal = Math.floor(amount / termMonths);
        const totalWindowMs = (settledAt || now).getTime() - disbursedAt.getTime();

        for (let k = 1; k <= installmentCount; k += 1) {
          const isFinalSettled = (category === 'SETTLED_NORMAL' || category === 'SETTLED_EARLY') && k === installmentCount;
          const principalPart = isFinalSettled
            ? remainingPrincipal
            : Math.min(remainingPrincipal - (category.startsWith('SETTLED') ? 0 : Math.max(100_000, monthlyPrincipal)), monthlyPrincipal);

          if (principalPart <= 0) break;
          const interestPart = Math.max(50_000, Math.round(remainingPrincipal * (monthlyRate / 100)));
          const isEarlyPayoffRow = category === 'SETTLED_EARLY' && isFinalSettled;
          const earlyFeePart = isEarlyPayoffRow ? Math.round(principalPart * 0.02) : 0;
          const penaltyPart = (category === 'OVERDUE_LATE' && k === installmentCount) ? Math.round(interestPart * 0.15) : 0;
          const totalPay = principalPart + interestPart + earlyFeePart + penaltyPart;

          remainingPrincipal -= principalPart;

          const paidAt = isFinalSettled && settledAt
            ? settledAt
            : clampDate(
                new Date(disbursedAt.getTime() + Math.floor((k / (installmentCount + (category.startsWith('SETTLED') ? 0 : 1))) * totalWindowMs)),
                addDays(now, -1),
              );

          const payId = stableId('pay', `${loanId}-rep-${k}`);
          const repDoc = {
            id: payId,
            referenceCode: stableRefCode('TX', payId),
            userId: borrower.id,
            loanId,
            type: 'REPAYMENT',
            repaymentMode: isEarlyPayoffRow ? 'FULL_PAYOFF' : 'INSTALLMENT',
            status: 'COMPLETED',
            currency: 'VND',
            installmentNumber: k,
            amount: dec(totalPay),
            principalAmount: dec(principalPart),
            interestAmount: dec(interestPart),
            penaltyAmount: dec(penaltyPart),
            feeAmount: dec(0),
            earlySettlementFeeAmount: dec(earlyFeePart),
            repaymentRefunded: false,
            idempotencyKey: `rep-hist:${payId}`,
            dueAt: paidAt,
            completedAt: paidAt,
            createdAt: paidAt,
            updatedAt: paidAt,
          };
          payments.push(repDoc);
          if (!firstPayment) firstPayment = repDoc;

          // Distribute proportional return to loan investors
          for (let s = 0; s < loanInvestments.length; s += 1) {
            const invItem = loanInvestments[s];
            const ratio = invItem.amountNum / amount;
            const invPrin = Math.round(principalPart * ratio);
            const invInt = Math.round(interestPart * ratio);
            const invEarlyFee = Math.round(earlyFeePart * ratio);
            const invTotal = invPrin + invInt + invEarlyFee;
            if (invTotal <= 0) continue;

            const payoutId = stableId('pay', `${payId}-ret-${s}`);
            payments.push({
              id: payoutId,
              referenceCode: stableRefCode('TX', payoutId),
              userId: invItem.doc.investorId,
              loanId,
              investmentId: invItem.doc.id,
              type: 'INVESTOR_RETURN',
              status: 'COMPLETED',
              currency: 'VND',
              installmentNumber: k,
              amount: dec(invTotal),
              principalAmount: dec(invPrin),
              interestAmount: dec(invInt),
              penaltyAmount: dec(0),
              feeAmount: dec(0),
              earlySettlementFeeAmount: dec(invEarlyFee),
              repaymentRefunded: false,
              idempotencyKey: `ret-hist:${payoutId}`,
              completedAt: paidAt,
              createdAt: paidAt,
              updatedAt: paidAt,
            });

            invItem.doc.principalReturned = dec(Number(invItem.doc.principalReturned.toString()) + invPrin);
            invItem.doc.interestReceived = dec(Number(invItem.doc.interestReceived.toString()) + invInt);
            invItem.doc.earlySettlementCompensationReceived = dec(
              Number(invItem.doc.earlySettlementCompensationReceived.toString()) + invEarlyFee,
            );
            invItem.doc.totalReceived = dec(Number(invItem.doc.totalReceived.toString()) + invTotal);
          }
        }
      }

      const fundingExp = category === 'FUNDING'
        ? (catIndex < 12 ? addDays(now, 1 + (catIndex % 2)) : addDays(now, 5 + Math.floor(rand() * 10)))
        : null;
      const appCtrId = category === 'FUNDING' ? stableId('ctr', `${loanId}:app`) : null;
      const appDocHash = appCtrId ? sha256Hex(`application-pdf:${loanId}:v1`) : null;

      const loanDoc = {
        id: loanId,
        referenceCode: refCode,
        borrowerId: borrower.id,
        amount: dec(amount),
        fundedAmount: dec(fundedAmount),
        reservedFundingAmount: dec(0),
        outstandingPrincipal: dec(remainingPrincipal),
        grossPrincipal: isDisbursed ? dec(amount) : null,
        netDisbursementAmount: isDisbursed ? dec(netDisbursement) : null,
        annualInterestRate: decExact(annualInterestRate, 2),
        acceptedInterestRatePerPeriod: decExact(monthlyRate, 4),
        acceptedPlatformFee: dec(isDisbursed ? feeAmount : Math.round(amount * 0.015)),
        platformFeePercentage: decExact(1.5, 2),
        termMonths,
        repaymentType,
        loanProductId,
        purpose: purposeObj.text,
        loanIntent: purposeObj.intent,
        currency: 'VND',
        status,
        applicationStep,
        repaymentStatus,
        overdueType,
        overdueDays,
        rescheduleCount,
        applicationSignatureStatus: category === 'REJECTED' && rand() < 0.2 ? 'PENDING' : 'SIGNED',
        currentApplicationContractId: appCtrId,
        currentApplicationContractVersion: appCtrId ? 1 : null,
        signedApplicationContractHash: appDocHash,
        applicationContractSignedAt: appCtrId ? createdAt : null,
        requiresHumanDecision: category === 'REVIEW',
        decisionMode: category === 'REVIEW' ? 'MANUAL' : 'ASSISTED',
        decisionOutcome,
        decisionSource: category === 'REVIEW' ? null : (rand() < 0.65 ? 'SYSTEM_POLICY' : 'STAFF'),
        disbursementDecisionMode: 'AUTO',
        disbursementApprovalStatus: isDisbursed ? 'AUTO_APPROVED' : 'PENDING',
        disbursementStatus: isDisbursed ? 'COMPLETED' : 'PENDING',
        fundedOrchestrationStatus: isDisbursed ? 'COMPLETED' : 'PENDING',
        blockchainStatus: isDisbursed ? 'CONFIRMED' : 'NOT_RECORDED',
        aiRiskLevel: null,
        aiRiskScore: null,
        aiProbabilityOfDefault: null,
        aiScoringStatus: 'PENDING',
        aiScoringAttemptCount: 0,
        aiScoringMissingInputs: [],
        fineractLoanId: ['ACTIVE', 'OVERDUE'].includes(status) ? `sim-fin-${loanId}` : null,
        servicingScheduleAvailable: ['ACTIVE', 'OVERDUE'].includes(status),
        servicingScheduleSyncedAt: ['ACTIVE', 'OVERDUE'].includes(status) ? now : null,
        nextInstallmentDueAt,
        fundingDurationDays: 14,
        fundingStartedAt,
        fundedAt,
        fundingExpiresAt: fundingExp,
        expectedDisbursementDate: addDays(createdAt, 3),
        actualDisbursementDate: disbursedAt,
        disbursedAt,
        activatedAt: disbursedAt,
        settledAt,
        defaultedAt,
        cancellationReason,
        createdAt,
        updatedAt: settledAt || disbursedAt || now,
        seedSource: SEED_SOURCE,
      };
      loans.push(loanDoc);

      // Application contract for seeded FUNDING loans so manual/auto invest finds a signed offer
      if (appCtrId) {
        contracts.push({
          id: appCtrId,
          referenceCode: stableRefCode('HD', appCtrId),
          userId: borrower.id,
          loanId,
          type: 'LOAN',
          scope: 'APPLICATION',
          status: 'ACTIVE',
          version: 1,
          documentHash: appDocHash,
          signedContractHash: appDocHash,
          signedContractVersion: 1,
          signedByUserId: borrower.id,
          signedAt: createdAt,
          generatedAt: createdAt,
          signatureMethod: 'HANDWRITTEN',
          termsSnapshot: {
            amount,
            termMonths,
            annualInterestRate,
            currency: 'VND',
          },
          identitySnapshot: {
            fullName: borrower.fullName,
          },
          createdAt,
          updatedAt: createdAt,
        });
      }

      // Contracts for funded / active / settled loans
      let contractDoc = null;
      if (isFundedStage) {
        const ctrId = stableId('ctr', loanId);
        const docHash = sha256Hex(`contract-pdf:${loanId}:v1`);
        const finalizedAt = fundedAt || createdAt;
        const sigMethod = rand() < 0.72 ? 'HANDWRITTEN' : 'SMART_CA';
        contractDoc = {
          id: ctrId,
          referenceCode: stableRefCode('HD', ctrId),
          userId: borrower.id,
          loanId,
          type: 'LOAN',
          scope: 'FUNDED',
          status: 'ACTIVE',
          version: 1,
          documentHash: docHash,
          signedContractHash: docHash,
          signedContractVersion: 1,
          signedByUserId: borrower.id,
          signedAt: finalizedAt,
          finalizedAt,
          generatedAt: finalizedAt,
          borrowerAcceptance: {
            signedAt: finalizedAt,
            signatureMethod: sigMethod,
            verified: true,
          },
          termsSnapshot: {
            amount,
            termMonths,
            annualInterestRate,
            currency: 'VND',
          },
          identitySnapshot: {
            fullName: borrower.fullName,
          },
          createdAt: finalizedAt,
          updatedAt: finalizedAt,
        };
        contracts.push(contractDoc);
      }

      // Overdue Ledger & Credit Score History for late & defaulted loans
      if (category === 'OVERDUE_LATE' || category === 'DEFAULTED') {
        const asOfDate = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
        const calcBase = Math.max(1_000_000, Math.round(remainingPrincipal * 0.2));
        const lateInterest = Math.round(calcBase * (overdueDays / 365) * 0.25);
        const legalCap = Math.round(calcBase * 0.3);
        const accrued = Math.min(lateInterest, legalCap);

        overdueLedgers.push({
          id: stableId('odl', `${loanId}-${overdueDays}`),
          loanId,
          borrowerId: borrower.id,
          installmentNumber: Math.max(1, Math.min(termMonths, Math.ceil(overdueDays / 30))),
          asOfDate,
          startDate: addDays(asOfDate, -overdueDays),
          endDate: asOfDate,
          overdueDays,
          accrualDays: overdueDays,
          calculationBase: calcBase,
          originalOverdueBase: calcBase,
          applicableRate: Number((annualInterestRate * 1.5).toFixed(2)),
          lateInterestRate: 10,
          overduePrincipalInterest: accrued,
          lateInterestOnUnpaidInterest: Math.round(accrued * 0.1),
          accruedAmount: accrued,
          accruedDelta: accrued,
          legalCap,
          capped: lateInterest >= legalCap,
          outstandingAmount: accrued,
          paidAmount: 0,
          postedAmount: accrued,
          collectionStatus: category === 'DEFAULTED' ? 'POSTED' : 'PROJECTED',
          ruleVersion: 'v1',
          legalPolicyVersion: 'VN-2025-v1',
          postingAt: addDays(now, -2),
          createdAt: addDays(now, -overdueDays),
          updatedAt: now,
        });

        const tierId = overdueDays >= 90 ? 'TIER_90_PLUS' : (overdueDays >= 30 ? 'TIER_30_89' : 'TIER_1_29');
        const delta = overdueDays >= 90 ? -(borrowerOrigScore - (403 + Math.floor(rand() * 48))) : (overdueDays >= 30 ? -35 : -15);
        creditHistory.push({
          id: stableId('csh', `${loanId}-${tierId}`),
          borrowerId: borrower.id,
          loanId,
          tierId,
          reason: 'OVERDUE_TIER_CROSSED',
          previousScore: borrowerOrigScore,
          delta,
          requestedDelta: delta,
          newScore: Math.max(CREDIT_SCORE_MIN, Math.min(CREDIT_SCORE_MAX, borrowerOrigScore + delta)),
          appliedAt: addDays(now, -Math.max(1, overdueDays - 10)),
          createdAt: now,
          updatedAt: now,
        });
      }

      // Reschedule requests & addenda for RESCHEDULED loans + open votes on ACTIVE loans
      if (category === 'RESCHEDULED' || (category === 'ACTIVE' && catIndex >= 50 && catIndex < 62)) {
        const isApplied = category === 'RESCHEDULED';
        const reqIdx = isApplied ? catIndex : (catIndex - 50);
        const reqStatus = isApplied
          ? 'APPLIED'
          : (reqIdx < 5 ? 'PENDING_VOTE' : (reqIdx < 8 ? 'APPROVED' : 'REJECTED'));
        const reqId = stableId('resreq', loanId);
        const reqAt = addDays(now, -(3 + Math.floor(rand() * 25)));
        const firstInv = loanInvestments[0]?.doc;

        const outSnapshot = {
          principal: dec(remainingPrincipal),
          interest: dec(Math.round(remainingPrincipal * 0.04)),
          fees: dec(0),
          penalties: dec(0),
          total: dec(Math.round(remainingPrincipal * 1.04)),
        };

        const schedItem = {
          installmentNumber: 1,
          dueDate: nextInstallmentDueAt || addDays(now, 20),
          principal: dec(Math.round(remainingPrincipal / 3)),
          interest: dec(Math.round(remainingPrincipal * 0.012)),
          fees: dec(0),
          penalties: dec(0),
          total: dec(Math.round(remainingPrincipal / 3 + remainingPrincipal * 0.012)),
          status: 'PENDING',
        };

        const addId = stableId('resadd', reqId);
        const addDocHash = sha256Hex(`resadd:${reqId}`);
        const propHash = sha256Hex(`resprop:${reqId}`);

        rescheduleRequests.push({
          id: reqId,
          loanId,
          borrowerId: borrower.id,
          status: reqStatus,
          reason: OVERDUE_REASONS[reqIdx % OVERDUE_REASONS.length],
          requestedFirstDueDate: addDays(now, 20),
          additionalPeriods: 2,
          startInstallmentNumber: 2,
          unpaidPeriodCount: Math.max(2, termMonths - 2),
          resultingPeriodCount: Math.max(4, termMonths),
          currentScheduleSnapshot: [schedItem],
          proposedScheduleSnapshot: [schedItem],
          outstandingSnapshot: outSnapshot,
          eligibleVotersSnapshot: firstInv ? [{
            investorId: firstInv.investorId,
            investmentIds: [firstInv.id],
            votingPrincipal: firstInv.amount,
            votingWeight: decExact(1, 4),
          }] : [],
          totalVotingPrincipalSnapshot: dec(amount),
          annualInterestRateSnapshot: decExact(annualInterestRate, 2),
          currency: 'VND',
          proposalHash: propHash,
          snapshotAt: reqAt,
          ...(isApplied ? {
            addendum: {
              id: addId,
              documentHash: addDocHash,
              generatedAt: reqAt,
            },
          } : {}),
          createdAt: reqAt,
          updatedAt: now,
        });

        if (isApplied) {
          rescheduleAddenda.push({
            id: addId,
            requestId: reqId,
            loanId,
            version: '1.0',
            proposalHash: propHash,
            documentHash: addDocHash,
            contentSnapshot: {
              loanReferenceCode: refCode,
              additionalPeriods: 2,
              newDueDate: addDays(now, 20).toISOString(),
            },
            generatedAt: reqAt,
            createdAt: reqAt,
            updatedAt: reqAt,
          });
        }
      }

      // Secondary transfers / exits on 45 ACTIVE loans
      if (category === 'ACTIVE' && loanInvestments.length > 0 && catIndex >= 80 && catIndex < 125) {
        const exitIdx = catIndex - 80;
        const sellerInv = loanInvestments[0].doc;
        const sellerAmt = loanInvestments[0].amountNum;
        const exitId = stableId('exit', sellerInv.id);
        const exitStatus = exitIdx < 28
          ? 'COMPLETED'
          : (exitIdx < 36 ? 'LISTED' : (exitIdx < 40 ? 'MATCHED' : (exitIdx < 43 ? 'PAYMENT_PENDING' : 'CANCELLED')));
        const listedAt = addDays(now, -(5 + Math.floor(rand() * 20)));
        const buyer = approvedInvestors.find((inv) => inv.id !== sellerInv.investorId) || approvedInvestors[0];

        const sellerAccept = {
          acceptedAt: listedAt.toISOString(),
          method: 'SMART_OTP',
          hash: sha256Hex(`exit-seller:${exitId}`),
        };
        const buyerAccept = {
          acceptedAt: addDays(listedAt, 1).toISOString(),
          method: 'SMART_OTP',
          hash: sha256Hex(`exit-buyer:${exitId}`),
        };

        exitRequests.push({
          id: exitId,
          loanId,
          investmentId: sellerInv.id,
          sellerInvestorId: sellerInv.investorId,
          buyerInvestorId: exitStatus !== 'LISTED' && exitStatus !== 'CANCELLED' ? buyer.id : null,
          status: exitStatus,
          requestedPrincipal: dec(sellerAmt),
          eligiblePrincipal: dec(sellerAmt),
          transferPrice: dec(Math.round(sellerAmt * 1.008)),
          currency: 'VND',
          loanVersion: 1,
          investmentVersion: 1,
          requestedAt: listedAt,
          listedAt,
          matchedAt: exitStatus !== 'LISTED' && exitStatus !== 'CANCELLED' ? addDays(listedAt, 1) : null,
          completedAt: exitStatus === 'COMPLETED' ? addDays(listedAt, 1.5) : null,
          cancelledAt: exitStatus === 'CANCELLED' ? addDays(listedAt, 2) : null,
          expiresAt: addDays(listedAt, 14),
          sellerAcceptance: sellerAccept,
          buyerAcceptance: exitStatus === 'COMPLETED' ? buyerAccept : null,
          createdAt: listedAt,
          updatedAt: now,
        });

        if (exitStatus === 'COMPLETED') {
          const xferId = stableId('xfer', exitId);
          const completedAt = addDays(listedAt, 1.5);
          transfers.push({
            id: xferId,
            exitRequestId: exitId,
            loanId,
            investmentId: sellerInv.id,
            fromInvestorId: sellerInv.investorId,
            toInvestorId: buyer.id,
            principalTransferred: dec(sellerAmt),
            transferPrice: dec(Math.round(sellerAmt * 1.008)),
            sellerOutstandingBefore: dec(sellerAmt),
            sellerOutstandingAfter: dec(0),
            buyerOutstandingBefore: dec(0),
            buyerOutstandingAfter: dec(sellerAmt),
            sellerAccruedInterestCutoff: dec(Math.round(sellerAmt * 0.008)),
            currency: 'VND',
            sellerAcceptance: sellerAccept,
            buyerAcceptance: buyerAccept,
            idempotencyKey: `xfer-hist:${xferId}`,
            buyerSavingsAccountId: `SAV_${buyer.id}`,
            sellerSavingsAccountId: `SAV_${sellerInv.investorId}`,
            status: 'COMPLETED',
            effectiveAt: completedAt,
            completedAt,
            createdAt: completedAt,
            updatedAt: completedAt,
          });

          sellerInv.status = 'TRANSFERRED';
          sellerInv.transferredPrincipal = dec(sellerAmt);

          const buyerInvId = stableId('inv', `buyer-${xferId}`);
          buyerInvestments.push({
            id: buyerInvId,
            referenceCode: stableRefCode('IV', buyerInvId),
            investorId: buyer.id,
            loanId,
            amount: dec(sellerAmt),
            fundedShareRatio: sellerInv.fundedShareRatio,
            fundingPath: 'CUSTODY',
            origin: 'MANUAL',
            authorizationMethod: 'SMART_OTP',
            status: 'ACTIVE',
            transferOriginId: xferId,
            transferredPrincipal: dec(0),
            refundedAmount: dec(0),
            principalReturned: dec(0),
            interestReceived: dec(0),
            earlySettlementCompensationReceived: dec(0),
            totalReceived: dec(0),
            loanOfferVersion: 1,
            ownershipEffectiveAt: completedAt,
            signedAt: completedAt,
            acceptedAt: completedAt,
            currency: 'VND',
            createdAt: completedAt,
            updatedAt: completedAt,
          });
        }
      }

      // Investor early settlement requests on 25 ACTIVE loans
      if (category === 'ACTIVE' && loanInvestments.length > 0 && catIndex >= 140 && catIndex < 165) {
        const isrIdx = catIndex - 140;
        const initInv = loanInvestments[0].doc;
        const isrStatus = isrIdx < 12
          ? 'COMPLETED'
          : (isrIdx < 17 ? 'WAITING_BORROWER' : (isrIdx < 21 ? 'INVESTOR_VOTING' : (isrIdx < 23 ? 'BORROWER_REJECTED' : 'EXPIRED')));
        const isrCreated = addDays(now, -(2 + Math.floor(rand() * 18)));
        const totalPrincipal = loanInvestments.reduce((sum, li) => sum + li.amountNum, 0);
        const uniqueInvestors = [...new Set(loanInvestments.map((li) => li.doc.investorId))];
        const voters = isrStatus === 'INVESTOR_VOTING'
          ? [{ investorId: initInv.investorId, decision: 'APPROVED', votedAt: isrCreated }]
          : uniqueInvestors.map((investorId) => ({
              investorId,
              decision: 'APPROVED',
              votedAt: addDays(isrCreated, 1),
            }));
        settlementRequests.push({
          id: stableId('isr', loanId),
          loanId,
          borrowerId: borrower.id,
          initiatorInvestorId: initInv.investorId,
          initiatingInvestmentId: initInv.id,
          settlementInitiator: 'INVESTOR_REQUEST',
          status: isrStatus,
          platformFeeTotal: 150_000,
          expiresAt: addDays(isrCreated, 7),
          timeWindowSnapshot: null,
          completedAt: isrStatus === 'COMPLETED' ? addDays(isrCreated, 2) : null,
          ownershipSnapshot: loanInvestments.map((li) => ({
            investmentId: li.doc.id,
            investorId: li.doc.investorId,
            status: 'CONFIRMED',
            outstandingOwnershipCents: String(Math.round(li.amountNum * 100)),
          })),
          voters,
          platformFeeAllocations: [],
          previewSnapshot: {
            remainingPrincipal: totalPrincipal,
            estimatedSettlementAmount: totalPrincipal,
            totalBorrowerPayable: totalPrincipal,
            futureInterestWaived: true,
          },
          quoteSnapshot: null,
          quoteToken: null,
          quoteHash: null,
          borrowerDecision: null,
          agreementEvidence: null,
          paymentId: null,
          failureCode: null,
          failureMessageSafe: null,
          createdAt: isrCreated,
          updatedAt: now,
        });
      }

      // Collect 12 representative loans for real Blockchain audit trail
      if (
        !pickedSampleCats.has(category) ||
        (category === 'ACTIVE' && blockchainSampleContexts.filter((x) => x.category === 'ACTIVE').length < 4)
      ) {
        if (['SETTLED_NORMAL', 'SETTLED_EARLY', 'ACTIVE', 'OVERDUE_LATE', 'RESCHEDULED', 'FUNDING'].includes(category) &&
            blockchainSampleContexts.length < 12) {
          pickedSampleCats.add(category);
          blockchainSampleContexts.push({
            category,
            loan: loanDoc,
            feeAmount,
            netDisbursement,
            firstPayment,
            contractDoc,
          });
        }
      }
    }

    // Verify 100% of credit-score band, slot, and debt-group policies before writing to MongoDB
    assertLoanPolicyInvariants(loans, borrowerProfilesMap, cohortPlan, initialOpenExposure, initialOpenCount);

    // Update Cohort 2 (debtGroup = 2) and downgrade Cohort 3 (debtGroup 3/4, POOR 403..450)
    for (const [bid, maxDpd] of cohort2MaxDpd.entries()) {
      const dg = determineDebtGroup(maxDpd);
      await db.collection('borrower_profiles').updateOne(
        { userId: bid },
        { $set: { debtGroup: dg, hasPriorDefault: false, updatedAt: now } },
      );
    }
    for (const [bid, maxDpd] of cohort3MaxDpd.entries()) {
      const dg = determineDebtGroup(maxDpd);
      const downgradedScore = 403 + Math.floor(rand() * 48); // POOR (403..450)
      await db.collection('borrower_profiles').updateOne(
        { userId: bid },
        {
          $set: {
            debtGroup: dg,
            hasPriorDefault: true,
            creditScore: downgradedScore,
            creditScoreUpdatedAt: now,
            updatedAt: now,
          },
        },
      );
    }

    const aiGenStats = await scoreLoansWithCreditScoringApi(db, loans, {
      aiBaseUrl,
      apiKey: aiApiKey,
      concurrency: 8,
    });

    const batches = [
      ['loans', loans],
      ['contracts', contracts],
      ['investments', [...investments, ...buyerInvestments]],
      ['investor_acceptances', acceptances],
      ['auto_invest_executions', autoExecs],
      ['platform_fee_transactions', feeTxs],
      ['financial_movements', movements],
      ['payments', payments],
      ['overdue_ledger', overdueLedgers],
      ['credit_score_history', creditHistory],
      ['reschedule_requests', rescheduleRequests],
      ['reschedule_addenda', rescheduleAddenda],
      ['investor_exit_requests', exitRequests],
      ['investment_transfers', transfers],
      ['investor_settlement_requests', settlementRequests],
    ];
    renderProgress('Phase 4/5 MongoDB   ', 0, batches.length);
    for (let b = 0; b < batches.length; b += 1) {
      const [colName, docs] = batches[b];
      await insertManyChunked(db.collection(colName), docs);
      renderProgress('Phase 4/5 MongoDB   ', b + 1, batches.length);
    }

    const aiBackfillStats = await backfillMissingAiScores(db, {
      aiBaseUrl,
      apiKey: aiApiKey,
      now,
    });
    const blockchainStats = await backfillBlockchainForAllUsers(db);

    console.info(`Production history seeded into "${dbName}":`);
    console.info(`  users added: ${userDocs.length} (total customers: ${allUsers.length})`);
    console.info(`  loans added: ${loans.length} | contracts: ${contracts.length}`);
    console.info(`  AI scored via credit_scoring_api: new=${aiGenStats.scored} (${(aiGenStats.elapsedMs / 1000).toFixed(2)}s), backfill=${aiBackfillStats.scored} (${(aiBackfillStats.elapsedMs / 1000).toFixed(2)}s)`);
    console.info(`  investments: ${investments.length + buyerInvestments.length} | payments: ${payments.length}`);
    console.info(`  reschedules: ${rescheduleRequests.length} | exits/transfers: ${exitRequests.length}/${transfers.length}`);
    console.info(`  auto-invest configs/execs: ${autoInvestConfigs.length}/${autoExecs.length} | smart-otp: ${smartOtpDocs.length}`);
    console.info(`  blockchain workflow events sent: ${blockchainStats.eventsSent} (borrowers: ${blockchainStats.borrowersCovered}, investors: ${blockchainStats.investorsCovered})`);
    console.info(`  total elapsed: script=${formatDuration(Date.now() - LOCAL_STARTED_AT)} | end-to-end=${formatDuration(Date.now() - SCRIPT_STARTED_AT)}`);
  } finally {
    clearProgressTicker();
    await connection.close();
  }
}

module.exports = {
  P2P_CREDIT_BANDS,
  OPEN_CAPACITY_STATUSES,
  LOAN_CATEGORY_SPEC,
  getCreditBand,
  determineDebtGroup,
  buildCohortPlan,
  buildOrderedLoanPlan,
  assertLoanPolicyInvariants,
  buildNewUsers,
  createPrng,
};

if (require.main === module) {
  void main().catch((error) => {
    console.error(error instanceof Error ? error.stack || error.message : String(error));
    process.exitCode = 1;
  });
}
