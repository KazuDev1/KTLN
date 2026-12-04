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

function renderProgress(label, current, total, width = 20) {
  const safeTotal = Math.max(1, total);
  const clamped = Math.min(safeTotal, Math.max(0, current));
  const ratio = clamped / safeTotal;
  const filled = Math.round(ratio * width);
  const pct = String(Math.round(ratio * 100)).padStart(3, ' ');
  const line = `  ${label}: [${'█'.repeat(filled)}${'░'.repeat(width - filled)}] ${pct}% (${clamped}/${safeTotal})`;
  if (process.stdout.isTTY) {
    process.stdout.write(`\r${line}${clamped === safeTotal ? '\n' : ''}`);
  } else if (clamped === safeTotal || clamped === 0 || clamped % 50 === 0) {
    console.info(line);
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
  if (!['--dry-run', '--apply', '--blockchain-backfill'].includes(flag) || extra.length) {
    throw new Error('Usage: node scripts/seed-production-history.cjs [--dry-run|--apply|--blockchain-backfill]');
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
    let email = `${baseSlug}.${i + 31}@pera.vn`;
    let emailSuffix = i + 31;
    while (usedEmails.has(email)) {
      emailSuffix += 1;
      email = `${baseSlug}.${emailSuffix}@pera.vn`;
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
    const creditScore = Math.min(CREDIT_SCORE_MAX, Math.max(455, 475 + Math.floor(rand() * 232)));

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
      homeOwnership: ['OWN', 'RENT', 'MORTGAGE', 'LIVING_WITH_FAMILY'][Math.floor(rand() * 4)],
      employmentLengthYears: 1 + Math.floor(rand() * 12),
      creditScore,
      debtGroup: creditScore >= 650 ? 1 : (creditScore >= 575 ? 2 : 3),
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
  for (let attempt = 0; attempt < 3; attempt += 1) {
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
      if (res.status < 500 || attempt === 2) {
        throw new Error(`Blockchain write failed (${res.status}) [${payload.eventType} ${payload.aggregateId}]: ${errText}`);
      }
    } catch (err) {
      if (attempt === 2) {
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
    if (l.disbursementStatus === 'COMPLETED' || ['SETTLED', 'ACTIVE', 'OVERDUE', 'RESCHEDULED'].includes(l.status)) return 3;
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

  const CONCURRENCY = 2;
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

async function main() {
  const { mode } = parseArgs(process.argv.slice(2));
  const now = new Date();
  const nodeEnv = process.env.NODE_ENV || 'development';
  const uri = process.env.MONGODB_URI;
  const dbName = process.env.MONGODB_DB_NAME || 'p2p_lending';
  const localMongo = /^mongodb:\/\/(?:[^/@]+@)?(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?]|$)/i;

  if (nodeEnv !== 'development' || !localMongo.test(uri ?? '') || !/^[a-z0-9_]+$/i.test(dbName)) {
    throw new Error('Configure a local development database in backend/.env.');
  }

  if (mode === 'dry-run') {
    console.log('[DRY-RUN] seed-production-history.cjs plan:');
    console.log('  - Top up customers to 200 total (~180 APPROVED eKYC, ~20 unapproved)');
    console.log('  - Backfill registration_jobs, smart_otp_credentials, auto_invest_configs');
    console.log('  - Generate 1,200 loans from 2025-10-01 to now across SETTLED (normal + early payoff), ACTIVE, OVERDUE, DEFAULTED, RESCHEDULED, FUNDING, FUNDED, REVIEW, REJECTED/CANCELLED');
    console.log('  - Generate contracts, investments, investor_acceptances, auto_invest_executions, secondary transfers/exits, reschedule requests/addenda, investor settlements, overdue_ledger, credit_score_history, platform_fee_transactions, financial_movements, payments');
    console.log('  - Backfill Fabric workflow events for 100% of borrowers with loans and investors with investments (--blockchain-backfill runs this phase standalone)');
    return;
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
    const approvedBorrowers = allUsers.filter((u) => u.primaryRole === 'BORROWER' && u.ekycStatus === 'APPROVED');
    const approvedInvestors = allUsers.filter((u) => u.primaryRole === 'INVESTOR' && u.ekycStatus === 'APPROVED');

    // Backfill registration_jobs & smart_otp_credentials across all 200 users
    const existingRegUserIds = new Set(
      (await db.collection('registration_jobs').find({}, { projection: { userId: 1 } }).toArray()).map((d) => d.userId),
    );
    const existingOtpUserIds = new Set(
      (await db.collection('smart_otp_credentials').find({}, { projection: { userId: 1 } }).toArray()).map((d) => d.userId),
    );
    const existingAutoInvestors = new Set(
      (await db.collection('auto_invest_configs').find({}, { projection: { investorId: 1 } }).toArray()).map((d) => d.investorId),
    );

    const regJobDocs = [];
    const smartOtpDocs = [];
    for (let i = 0; i < allUsers.length; i += 1) {
      const u = allUsers[i];
      const regAt = u.createdAt instanceof Date ? u.createdAt : new Date(u.createdAt || now);
      if (!existingRegUserIds.has(u.id)) {
        regJobDocs.push({
          id: stableId('job', u.id),
          correlationId: stableId('corr', u.id),
          idempotencyKey: `reg-hist:${u.id}`,
          userId: u.id,
          status: 'COMPLETED',
          keycloakUserId: u.keycloakUserId ?? null,
          fineractClientId: null,
          fineractSavingsAccountId: null,
          attemptCount: 1,
          lastErrorCode: null,
          compensationRequired: false,
          createdAt: regAt,
          updatedAt: regAt,
        });
      }
      if (!existingOtpUserIds.has(u.id) && (u.ekycStatus === 'APPROVED' || i % 3 === 0)) {
        smartOtpDocs.push({
          id: stableId('sotp', u.id),
          userId: u.id,
          secretEncrypted: sha256Hex(`smart-otp-secret:${u.id}`),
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
    }
    renderProgress('Phase 2/5 Profiles  ', 0, 3);
    await insertManyChunked(db.collection('registration_jobs'), regJobDocs);
    renderProgress('Phase 2/5 Profiles  ', 1, 3);
    await insertManyChunked(db.collection('smart_otp_credentials'), smartOtpDocs);
    renderProgress('Phase 2/5 Profiles  ', 2, 3);

    // Auto-invest configs for 47 approved investors
    const autoInvestConfigs = [];
    let autoCount = 0;
    for (const invUser of approvedInvestors) {
      if (existingAutoInvestors.has(invUser.id) || autoCount >= 47) continue;
      autoCount += 1;
      const cfgStatus = autoCount <= 35 ? 'ACTIVE' : (autoCount <= 43 ? 'PAUSED' : 'CANCELLED');
      const totalBudget = (150 + Math.floor(rand() * 850)) * 1_000_000;
      const activePrincipal = cfgStatus === 'CANCELLED' ? 0 : Math.round(totalBudget * (0.25 + rand() * 0.45));
      const eligibleAmount = Math.max(0, totalBudget - activePrincipal);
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
    renderProgress('Phase 2/5 Profiles  ', 3, 3);

    const activeAutoConfigs = autoInvestConfigs.filter((c) => c.status === 'ACTIVE');

    // Normalize existing servicing loans so loanWatch coverage is 100% fresh
    await db.collection('loans').updateMany(
      { status: { $in: ['ACTIVE', 'RESCHEDULED', 'OVERDUE'] } },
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

    // Build 1,200 loans over 1 year (2025-10-01 -> now)
    // Spec distribution:
    // 0..404 (405): SETTLED (normal)
    // 405..479 (75): SETTLED (early payoff)
    // 480..869 (390): ACTIVE (35 dueSoon, 355 current)
    // 870..979 (110): OVERDUE (late)
    // 980..1024 (45): OVERDUE (DEFAULTED)
    // 1025..1059 (35): RESCHEDULED
    // 1060..1114 (55): FUNDING (12 expiring in 3 days)
    // 1115..1139 (25): FUNDED (awaiting disbursement)
    // 1140..1169 (30): SUBMITTED / CREDIT_ASSESSMENT (review queue)
    // 1170..1187 (18): REJECTED
    // 1188..1199 (12): CANCELLED
    const TOTAL_LOANS = 1200;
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
    const defaultedBorrowerIds = new Set();
    const blockchainSampleContexts = [];
    const pickedSampleCats = new Set();

    const fullSpanMs = now.getTime() - HISTORY_START.getTime();
    let investorCursor = 0;
    let autoCursor = 0;

    renderProgress('Phase 3/5 Loans Gen ', 0, TOTAL_LOANS);
    for (let i = 0; i < TOTAL_LOANS; i += 1) {
      if ((i + 1) % 100 === 0 || i + 1 === TOTAL_LOANS) {
        renderProgress('Phase 3/5 Loans Gen ', i + 1, TOTAL_LOANS);
      }
      const borrower = approvedBorrowers[Math.floor(rand() * approvedBorrowers.length)];
      const loanId = stableId('loan', `hist-loan-${i}`);
      const refCode = stableRefCode('LN', loanId);

      let category;
      if (i < 405) category = 'SETTLED_NORMAL';
      else if (i < 480) category = 'SETTLED_EARLY';
      else if (i < 870) category = 'ACTIVE';
      else if (i < 980) category = 'OVERDUE_LATE';
      else if (i < 1025) category = 'DEFAULTED';
      else if (i < 1060) category = 'RESCHEDULED';
      else if (i < 1115) category = 'FUNDING';
      else if (i < 1140) category = 'FUNDED';
      else if (i < 1170) category = 'REVIEW';
      else if (i < 1188) category = 'REJECTED';
      else category = 'CANCELLED';

      const termMonths = [3, 6, 9, 12, 18, 24][Math.floor(rand() * 6)];
      const amount = (10 + Math.floor(rand() * 111)) * 1_000_000; // 10M - 120M VND multiples of 1M
      const annualInterestRate = Number((10.8 + Math.floor(rand() * 19) * 0.45).toFixed(2));
      const monthlyRate = annualInterestRate / 12;
      const loanProductId = termMonths <= 6 ? 1 : 2;
      const repaymentType = termMonths === 3 && rand() < 0.25 ? 'BULLET' : 'INSTALLMENT';
      const purposeObj = PURPOSES[Math.floor(rand() * PURPOSES.length)];
      const riskRoll = rand();
      const aiRiskLevel = category === 'DEFAULTED' || category === 'OVERDUE_LATE'
        ? (riskRoll < 0.45 ? 'HIGH' : 'MEDIUM')
        : (riskRoll < 0.58 ? 'LOW' : (riskRoll < 0.88 ? 'MEDIUM' : 'HIGH'));
      const aiRiskScore = aiRiskLevel === 'LOW'
        ? Math.round(720 + rand() * 110)
        : (aiRiskLevel === 'MEDIUM' ? Math.round(580 + rand() * 120) : Math.round(410 + rand() * 140));

      // Assign realistic dates according to lifecycle category
      let createdAt;
      if (category === 'SETTLED_NORMAL' || category === 'SETTLED_EARLY') {
        // Mostly originated between Oct 2025 and Sep 2026 so they had time to settle
        const maxOrigin = new Date(now.getTime() - 45 * DAY_MS);
        const minOrigin = Math.max(HISTORY_START.getTime(), new Date(borrower.createdAt || HISTORY_START).getTime());
        const originSpan = Math.max(DAY_MS, maxOrigin.getTime() - minOrigin);
        createdAt = new Date(minOrigin + Math.floor(rand() * originSpan));
      } else if (category === 'FUNDING' || category === 'FUNDED' || category === 'REVIEW') {
        // Originated recently (last 18 days)
        createdAt = addDays(now, -(1 + Math.floor(rand() * 17)));
      } else if (category === 'DEFAULTED') {
        const minOrigin = Math.max(HISTORY_START.getTime(), new Date(borrower.createdAt || HISTORY_START).getTime());
        const maxOrigin = now.getTime() - 140 * DAY_MS;
        createdAt = new Date(minOrigin + Math.floor(rand() * Math.max(DAY_MS, maxOrigin - minOrigin)));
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

      // Determine status, repayment & outstanding principal
      let status;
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
        status = 'SETTLED';
        repaymentStatus = 'SETTLED';
        const minSettle = addDays(disbursedAt, 32);
        const maxSettle = now.getTime() - DAY_MS;
        settledAt = new Date(minSettle.getTime() + Math.floor(rand() * Math.max(DAY_MS, maxSettle - minSettle.getTime())));
      } else if (category === 'ACTIVE') {
        status = 'ACTIVE';
        repaymentStatus = 'CURRENT';
        const activeIdx = i - 480;
        nextInstallmentDueAt = activeIdx < 35
          ? addDays(now, 1 + (activeIdx % 2)) // 35 loans due soon within 1-2 days!
          : addDays(now, 5 + Math.floor(rand() * 24));
      } else if (category === 'OVERDUE_LATE') {
        status = 'OVERDUE';
        repaymentStatus = 'OVERDUE';
        overdueType = 'INSTALLMENT_OVERDUE';
        overdueDays = 5 + Math.floor(rand() * 85);
        nextInstallmentDueAt = addDays(now, -overdueDays);
      } else if (category === 'DEFAULTED') {
        status = 'OVERDUE';
        repaymentStatus = 'DEFAULTED';
        overdueType = 'DEFAULTED';
        overdueDays = 95 + Math.floor(rand() * 145);
        defaultedAt = addDays(now, -Math.max(5, overdueDays - 90));
        nextInstallmentDueAt = addDays(now, -overdueDays);
        defaultedBorrowerIds.add(borrower.id);
      } else if (category === 'RESCHEDULED') {
        status = 'RESCHEDULED';
        repaymentStatus = 'CURRENT';
        rescheduleCount = rand() < 0.8 ? 1 : 2;
        nextInstallmentDueAt = addDays(now, 10 + Math.floor(rand() * 25));
      } else if (category === 'FUNDING') {
        status = 'FUNDING';
      } else if (category === 'FUNDED') {
        status = 'FUNDED';
      } else if (category === 'REVIEW') {
        status = rand() < 0.55 ? 'SUBMITTED' : 'CREDIT_ASSESSMENT';
        decisionOutcome = 'PENDING';
      } else if (category === 'REJECTED') {
        status = 'REJECTED';
        decisionOutcome = 'REJECTED';
      } else {
        status = 'CANCELLED';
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
          const invStatus = status === 'SETTLED'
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
        ? ((i - 1060) < 12 ? addDays(now, 1 + ((i - 1060) % 2)) : addDays(now, 5 + Math.floor(rand() * 10)))
        : null;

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
        repaymentStatus,
        overdueType,
        overdueDays,
        rescheduleCount,
        applicationSignatureStatus: category === 'REJECTED' && rand() < 0.2 ? 'PENDING' : 'SIGNED',
        requiresHumanDecision: category === 'REVIEW',
        decisionMode: category === 'REVIEW' ? 'MANUAL' : 'ASSISTED',
        decisionOutcome,
        decisionSource: category === 'REVIEW' ? null : (rand() < 0.65 ? 'SYSTEM_POLICY' : 'STAFF'),
        disbursementDecisionMode: 'AUTO',
        disbursementApprovalStatus: isDisbursed ? 'AUTO_APPROVED' : 'PENDING',
        disbursementStatus: isDisbursed ? 'COMPLETED' : 'PENDING',
        fundedOrchestrationStatus: isDisbursed ? 'COMPLETED' : 'PENDING',
        blockchainStatus: isDisbursed ? 'CONFIRMED' : 'NOT_RECORDED',
        aiRiskLevel,
        aiRiskScore,
        aiProbabilityOfDefault: Number((aiRiskLevel === 'HIGH' ? 0.28 : (aiRiskLevel === 'MEDIUM' ? 0.11 : 0.03)).toFixed(4)),
        fineractLoanId: ['ACTIVE', 'RESCHEDULED', 'OVERDUE'].includes(status) ? `sim-fin-${loanId}` : null,
        servicingScheduleAvailable: ['ACTIVE', 'RESCHEDULED', 'OVERDUE'].includes(status),
        servicingScheduleSyncedAt: ['ACTIVE', 'RESCHEDULED', 'OVERDUE'].includes(status) ? now : null,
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
        const delta = overdueDays >= 90 ? -65 : (overdueDays >= 30 ? -35 : -15);
        creditHistory.push({
          id: stableId('csh', `${loanId}-${tierId}`),
          borrowerId: borrower.id,
          loanId,
          tierId,
          reason: 'OVERDUE_TIER_CROSSED',
          previousScore: 680,
          delta,
          requestedDelta: delta,
          newScore: Math.max(CREDIT_SCORE_MIN, Math.min(CREDIT_SCORE_MAX, 680 + delta)),
          appliedAt: addDays(now, -Math.max(1, overdueDays - 10)),
          createdAt: now,
          updatedAt: now,
        });
      }

      // Reschedule requests & addenda for RESCHEDULED loans + open votes on ACTIVE loans
      if (category === 'RESCHEDULED' || (category === 'ACTIVE' && (i - 480) >= 50 && (i - 480) < 62)) {
        const isApplied = category === 'RESCHEDULED';
        const reqIdx = isApplied ? (i - 1025) : (i - 530);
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
      if (category === 'ACTIVE' && loanInvestments.length > 0 && (i - 480) >= 80 && (i - 480) < 125) {
        const exitIdx = (i - 480) - 80;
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
      if (category === 'ACTIVE' && loanInvestments.length > 0 && (i - 480) >= 140 && (i - 480) < 165) {
        const isrIdx = (i - 480) - 140;
        const initInv = loanInvestments[0].doc;
        const isrStatus = isrIdx < 12
          ? 'COMPLETED'
          : (isrIdx < 17 ? 'WAITING_BORROWER' : (isrIdx < 21 ? 'INVESTOR_VOTING' : (isrIdx < 23 ? 'BORROWER_REJECTED' : 'EXPIRED')));
        const isrCreated = addDays(now, -(2 + Math.floor(rand() * 18)));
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
          completedAt: isrStatus === 'COMPLETED' ? addDays(isrCreated, 2) : null,
          ownershipSnapshot: loanInvestments.map((li) => ({
            investorId: li.doc.investorId,
            investmentId: li.doc.id,
            amount: li.amountNum,
          })),
          voters: [],
          platformFeeAllocations: [],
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

    // Downgrade borrower_profiles for defaulted borrowers
    if (defaultedBorrowerIds.size > 0) {
      await db.collection('borrower_profiles').updateMany(
        { userId: { $in: [...defaultedBorrowerIds] } },
        { $set: { debtGroup: 5, hasPriorDefault: true, updatedAt: now } },
      );
    }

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

    const blockchainStats = await backfillBlockchainForAllUsers(db);

    console.info(`Production history seeded into "${dbName}":`);
    console.info(`  users added: ${userDocs.length} (total customers: ${allUsers.length})`);
    console.info(`  loans added: ${loans.length} | contracts: ${contracts.length}`);
    console.info(`  investments: ${investments.length + buyerInvestments.length} | payments: ${payments.length}`);
    console.info(`  reschedules: ${rescheduleRequests.length} | exits/transfers: ${exitRequests.length}/${transfers.length}`);
    console.info(`  auto-invest configs/execs: ${autoInvestConfigs.length}/${autoExecs.length} | smart-otp: ${smartOtpDocs.length}`);
    console.info(`  blockchain workflow events sent: ${blockchainStats.eventsSent} (borrowers: ${blockchainStats.borrowersCovered}, investors: ${blockchainStats.investorsCovered})`);
  } finally {
    await connection.close();
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.stack || error.message : String(error));
  process.exitCode = 1;
});
