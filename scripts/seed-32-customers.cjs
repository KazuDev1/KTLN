'use strict';

const { execFileSync } = require('node:child_process');
const crypto = require('node:crypto');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

const backendDir = path.resolve(__dirname, '..', 'backend');
const dotenv = require(path.join(backendDir, 'node_modules', 'dotenv'));
const mongoose = require(path.join(backendDir, 'node_modules', 'mongoose'));
const {
  CreateBucketCommand,
  HeadBucketCommand,
  PutObjectCommand,
  S3Client,
} = require(path.join(backendDir, 'node_modules', '@aws-sdk', 'client-s3'));

dotenv.config({ path: path.join(backendDir, '.env') });

const BASE32_CROCKFORD = '0123456789abcdefghjkmnpqrstvwxyz';
const PBKDF2_ITERATIONS = 120_000;
const PBKDF2_KEY_LENGTH = 32;
const PBKDF2_DIGEST = 'sha256';
const DEFAULT_PIN = '123456';
const SEED_SOURCE = 'pera-demo-customers-v1';
const CANONICAL_SEED_SOURCE = 'pera-dev-canonical-users-v1';

function parseArgs(argv) {
  let dryRun = false;
  let force = false;
  let skipImages = false;
  let password = process.env.SEED_CUSTOMER_PASSWORD || 'TestClient123@';

  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (arg === '--dry-run') {
      dryRun = true;
    } else if (arg === '--force') {
      force = true;
    } else if (arg === '--skip-images') {
      skipImages = true;
    } else if (arg === '--password' && argv[i + 1]) {
      password = argv[i + 1];
      i += 1;
    } else if (arg.startsWith('--password=')) {
      password = arg.slice('--password='.length);
    }
  }

  return { dryRun, force, password, skipImages };
}

function generateCanonicalId(prefix) {
  const bytes = Buffer.alloc(16);
  bytes.writeUIntBE(Date.now(), 0, 6);
  crypto.randomFillSync(bytes, 6);

  let str = BASE32_CROCKFORD[(bytes[0] >> 5) & 0x07] + BASE32_CROCKFORD[bytes[0] & 0x1f];
  let bitBuffer = 0;
  let bitCount = 0;

  for (let i = 1; i < bytes.length; i += 1) {
    bitBuffer = (bitBuffer << 8) | bytes[i];
    bitCount += 8;
    while (bitCount >= 5) {
      bitCount -= 5;
      str += BASE32_CROCKFORD[(bitBuffer >> bitCount) & 0x1f];
    }
  }

  return `${prefix}_${str}`;
}

function hashPbkdf2(plainText) {
  const salt = crypto.randomBytes(16).toString('hex');
  const derived = crypto.pbkdf2Sync(
    plainText,
    salt,
    PBKDF2_ITERATIONS,
    PBKDF2_KEY_LENGTH,
    PBKDF2_DIGEST,
  );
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

function hashCitizenId(citizenId) {
  return crypto.createHash('sha256').update(citizenId).digest('hex');
}

function maskCitizenId(citizenId) {
  return `${citizenId.slice(0, 4)}****${citizenId.slice(-4)}`;
}

function buildCitizenId(provinceCode, birthYear, gender, serial) {
  const centuryGenderCode =
    birthYear >= 2000
      ? gender === 'MALE'
        ? '2'
        : '3'
      : gender === 'MALE'
        ? '0'
        : '1';
  const yearTwoDigits = String(birthYear).slice(-2);
  const sixDigits = String(serial).padStart(6, '0');
  return `${provinceCode}${centuryGenderCode}${yearTwoDigits}${sixDigits}`;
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

const CUSTOMER_TEMPLATES = [
  // ==================== 20 KHÁCH HÀNG NGƯỜI VAY (BORROWER) ====================
  {
    fullName: 'Nguyễn Minh Tuấn',
    gender: 'MALE',
    dob: '1993-04-12',
    phone: '+84903418271',
    role: 'BORROWER',
    ekycStatus: 'APPROVED',
    provinceCode: '079',
    serial: 418271,
    address: '214 Nguyễn Văn Cừ, Phường 4, Quận 5, TP. Hồ Chí Minh',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty TNHH Phần mềm FPT',
    monthlyIncome: 28_500_000,
    homeOwnership: 'RENT',
    employmentLengthYears: 5,
    creditScore: 706,
    debtGroup: 1,
  },
  {
    fullName: 'Trần Thị Thu Thảo',
    gender: 'FEMALE',
    dob: '1995-08-23',
    phone: '+84914726382',
    role: 'BORROWER',
    ekycStatus: 'APPROVED',
    provinceCode: '001',
    serial: 529104,
    address: '45 Thái Hà, Phường Trung Liệt, Quận Đống Đa, Hà Nội',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty Cổ phần Bán lẻ Kỹ thuật số FPT',
    monthlyIncome: 21_000_000,
    homeOwnership: 'MORTGAGE',
    employmentLengthYears: 4,
    creditScore: 706,
    debtGroup: 1,
  },
  {
    fullName: 'Lê Hoàng Phúc',
    gender: 'MALE',
    dob: '1989-11-05',
    phone: '+84938519264',
    role: 'BORROWER',
    ekycStatus: 'APPROVED',
    provinceCode: '048',
    serial: 183920,
    address: '108 Nguyễn Văn Linh, Phường Nam Dương, Quận Hải Châu, Đà Nẵng',
    employmentStatus: 'SELF_EMPLOYED',
    employerName: 'Hộ kinh doanh Thiết bị Điện tử Hoàng Phúc',
    monthlyIncome: 34_000_000,
    homeOwnership: 'OWN',
    employmentLengthYears: 7,
    creditScore: 706,
    debtGroup: 1,
  },
  {
    fullName: 'Phạm Ngọc Hân',
    gender: 'FEMALE',
    dob: '1998-02-19',
    phone: '+84962148735',
    role: 'BORROWER',
    ekycStatus: 'APPROVED',
    provinceCode: '079',
    serial: 604812,
    address: '88 Phan Xích Long, Phường 2, Quận Phú Nhuận, TP. Hồ Chí Minh',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty TNHH Thương mại Dịch vụ Tiki',
    monthlyIncome: 17_500_000,
    homeOwnership: 'RENT',
    employmentLengthYears: 3,
    creditScore: 685,
    debtGroup: 1,
  },
  {
    fullName: 'Võ Quốc Bảo',
    gender: 'MALE',
    dob: '1986-07-30',
    phone: '+84975234918',
    role: 'BORROWER',
    ekycStatus: 'APPROVED',
    provinceCode: '092',
    serial: 274815,
    address: '62 Đường 30/4, Phường An Phú, Quận Ninh Kiều, Cần Thơ',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty Cổ phần Thủy sản Mekong',
    monthlyIncome: 26_000_000,
    homeOwnership: 'OWN',
    employmentLengthYears: 9,
    creditScore: 706,
    debtGroup: 1,
  },
  {
    fullName: 'Đặng Thị Kim Oanh',
    gender: 'FEMALE',
    dob: '1991-12-03',
    phone: '+84983672145',
    role: 'BORROWER',
    ekycStatus: 'APPROVED',
    provinceCode: '031',
    serial: 319402,
    address: '192 Lạch Tray, Phường Lạch Tray, Quận Ngô Quyền, Hải Phòng',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty TNHH Logistics Tân Cảng Miền Bắc',
    monthlyIncome: 19_000_000,
    homeOwnership: 'MORTGAGE',
    employmentLengthYears: 6,
    creditScore: 695,
    debtGroup: 1,
  },
  {
    fullName: 'Bùi Đức Mạnh',
    gender: 'MALE',
    dob: '1996-06-15',
    phone: '+84358914203',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '001',
    serial: 742019,
    address: '15 Lê Văn Lương, Phường Nhân Chính, Quận Thanh Xuân, Hà Nội',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty Cổ phần VNPAY',
    monthlyIncome: 31_000_000,
    homeOwnership: 'RENT',
    employmentLengthYears: 4,
    creditScore: 706,
    debtGroup: 1,
  },
  {
    fullName: 'Hoàng Thị Mỹ Linh',
    gender: 'FEMALE',
    dob: '1994-09-27',
    phone: '+84382467519',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '074',
    serial: 482011,
    address: '305 Đại lộ Bình Dương, Phường Chánh Nghĩa, TP. Thủ Dầu Một, Bình Dương',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty TNHH Điện tử Samsung HCMC CE Complex',
    monthlyIncome: 16_800_000,
    homeOwnership: 'RENT',
    employmentLengthYears: 5,
    creditScore: 672,
    debtGroup: 1,
  },
  {
    fullName: 'Ngô Tấn Tài',
    gender: 'MALE',
    dob: '1984-03-08',
    phone: '+84703928147',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '075',
    serial: 109384,
    address: '74 Phạm Văn Thuận, Phường Tân Tiến, TP. Biên Hòa, Đồng Nai',
    employmentStatus: 'SELF_EMPLOYED',
    employerName: 'Cơ sở Vật liệu Xây dựng Tấn Tài',
    monthlyIncome: 38_000_000,
    homeOwnership: 'OWN',
    employmentLengthYears: 11,
    creditScore: 706,
    debtGroup: 1,
  },
  {
    fullName: 'Dương Minh Khôi',
    gender: 'MALE',
    dob: '2000-01-22',
    phone: '+84795182634',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '079',
    serial: 851209,
    address: '512 Lê Văn Việt, Phường Tăng Nhơn Phú A, TP. Thủ Đức, TP. Hồ Chí Minh',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty Cổ phần Giao Hàng Nhanh',
    monthlyIncome: 14_500_000,
    homeOwnership: 'RENT',
    employmentLengthYears: 2,
    creditScore: 645,
    debtGroup: 1,
  },
  {
    fullName: 'Phan Thị Thanh Trúc',
    gender: 'FEMALE',
    dob: '1992-10-14',
    phone: '+84836491728',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '056',
    serial: 392817,
    address: '129 Trần Phú, Phường Lộc Thọ, TP. Nha Trang, Khánh Hòa',
    employmentStatus: 'SELF_EMPLOYED',
    employerName: 'Spa & Mỹ phẩm Thanh Trúc',
    monthlyIncome: 22_000_000,
    homeOwnership: 'MORTGAGE',
    employmentLengthYears: 5,
    creditScore: 690,
    debtGroup: 1,
  },
  {
    fullName: 'Trương Quang Huy',
    gender: 'MALE',
    dob: '1990-05-09',
    phone: '+84868129345',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '046',
    serial: 218390,
    address: '36 Hùng Vương, Phường Phú Hội, TP. Huế, Thừa Thiên Huế',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty TNHH Dịch vụ Du lịch Hương Giang',
    monthlyIncome: 18_200_000,
    homeOwnership: 'OWN',
    employmentLengthYears: 6,
    creditScore: 702,
    debtGroup: 1,
  },
  {
    fullName: 'Huỳnh Gia Bảo',
    gender: 'MALE',
    dob: '1997-08-04',
    phone: '+84889371625',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '079',
    serial: 662301,
    address: '178 Cộng Hòa, Phường 12, Quận Tân Bình, TP. Hồ Chí Minh',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty Cổ phần VNG',
    monthlyIncome: 33_500_000,
    homeOwnership: 'RENT',
    employmentLengthYears: 3,
    creditScore: 706,
    debtGroup: 1,
  },
  {
    fullName: 'Lý Thị Bảo Ngọc',
    gender: 'FEMALE',
    dob: '1999-03-16',
    phone: '+84904827163',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '001',
    serial: 774128,
    address: '91 Nguyễn Khang, Phường Yên Hòa, Quận Cầu Giấy, Hà Nội',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty TNHH Truyền thông Số Việt',
    monthlyIncome: 15_500_000,
    homeOwnership: 'RENT',
    employmentLengthYears: 2,
    creditScore: 630,
    debtGroup: 1,
  },
  {
    fullName: 'Đỗ Văn Hưng',
    gender: 'MALE',
    dob: '1987-11-29',
    phone: '+84915938274',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '027',
    serial: 145829,
    address: '28 Lý Thái Tổ, Phường Suối Hoa, TP. Bắc Ninh, Bắc Ninh',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty TNHH Samsung Electronics Việt Nam',
    monthlyIncome: 24_000_000,
    homeOwnership: 'OWN',
    employmentLengthYears: 8,
    creditScore: 706,
    debtGroup: 1,
  },
  {
    fullName: 'Mai Thị Hồng Nhung',
    gender: 'FEMALE',
    dob: '1993-07-07',
    phone: '+84937162849',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '079',
    serial: 503918,
    address: '402 Nguyễn Thị Thập, Phường Tân Quy, Quận 7, TP. Hồ Chí Minh',
    employmentStatus: 'EMPLOYED',
    employerName: 'Bệnh viện Đa khoa Tâm Anh TP.HCM',
    monthlyIncome: 29_000_000,
    homeOwnership: 'MORTGAGE',
    employmentLengthYears: 6,
    creditScore: 706,
    debtGroup: 1,
  },
  {
    fullName: 'Tạ Quốc Dũng',
    gender: 'MALE',
    dob: '1988-01-31',
    phone: '+84942817365',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '001',
    serial: 339104,
    address: '14 Ngọc Khánh, Phường Giảng Võ, Quận Ba Đình, Hà Nội',
    employmentStatus: 'SELF_EMPLOYED',
    employerName: 'Xưởng Nội thất Gỗ Tự nhiên Quốc Dũng',
    monthlyIncome: 27_000_000,
    homeOwnership: 'OWN',
    employmentLengthYears: 7,
    creditScore: 660,
    debtGroup: 2,
  },
  {
    fullName: 'Châu Minh Nhật',
    gender: 'MALE',
    dob: '2001-09-11',
    phone: '+84965391827',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '048',
    serial: 912304,
    address: '75 Ngô Quyền, Phường Thọ Quang, Quận Sơn Trà, Đà Nẵng',
    employmentStatus: 'OTHER',
    employerName: 'Thiết kế Tự do (Freelancer)',
    monthlyIncome: 11_500_000,
    homeOwnership: 'RENT',
    employmentLengthYears: 1,
    creditScore: 580,
    debtGroup: 1,
  },
  {
    fullName: 'Lâm Thị Phương Anh',
    gender: 'FEMALE',
    dob: '1995-05-25',
    phone: '+84978462913',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '079',
    serial: 618293,
    address: '63 Nguyễn Oanh, Phường 10, Quận Gò Vấp, TP. Hồ Chí Minh',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty Cổ phần Chuỗi Thực phẩm TH',
    monthlyIncome: 16_000_000,
    homeOwnership: 'RENT',
    employmentLengthYears: 3,
    creditScore: 615,
    debtGroup: 2,
  },
  {
    fullName: 'Cao Thành Long',
    gender: 'MALE',
    dob: '1985-10-18',
    phone: '+84989172638',
    role: 'BORROWER',
    ekycStatus: 'SUBMITTED',
    provinceCode: '079',
    serial: 204819,
    address: '95 Kinh Dương Vương, Phường 12, Quận 6, TP. Hồ Chí Minh',
    employmentStatus: 'SELF_EMPLOYED',
    employerName: 'Đại lý Phân phối Hàng tiêu dùng Thành Long',
    monthlyIncome: 42_000_000,
    homeOwnership: 'OWN',
    employmentLengthYears: 10,
    creditScore: 706,
    debtGroup: 1,
  },

  // ==================== 10 KHÁCH HÀNG NHÀ ĐẦU TƯ (INVESTOR) ====================
  {
    fullName: 'Nguyễn Hữu Thắng',
    gender: 'MALE',
    dob: '1982-06-10',
    phone: '+84902736451',
    role: 'INVESTOR',
    ekycStatus: 'APPROVED',
    provinceCode: '079',
    serial: 112948,
    address: '28 Võ Văn Tần, Phường Võ Thị Sáu, Quận 3, TP. Hồ Chí Minh',
    bankName: 'HD Bank',
    bankAccountSuffix: '8821',
    riskTolerance: 'AGGRESSIVE',
    investmentTier: 'PREMIUM',
  },
  {
    fullName: 'Trần Minh Nguyệt',
    gender: 'FEMALE',
    dob: '1986-04-02',
    phone: '+84918475629',
    role: 'INVESTOR',
    ekycStatus: 'APPROVED',
    provinceCode: '001',
    serial: 229384,
    address: '104 Bà Triệu, Phường Nguyễn Du, Quận Hai Bà Trưng, Hà Nội',
    bankName: 'Vietcombank',
    bankAccountSuffix: '4519',
    riskTolerance: 'MODERATE',
    investmentTier: 'PREMIUM',
  },
  {
    fullName: 'Lê Anh Khoa',
    gender: 'MALE',
    dob: '1991-09-14',
    phone: '+84934829176',
    role: 'INVESTOR',
    ekycStatus: 'APPROVED',
    provinceCode: '079',
    serial: 448201,
    address: '19 Nguyễn Hữu Cảnh, Phường 22, Quận Bình Thạnh, TP. Hồ Chí Minh',
    bankName: 'Techcombank',
    bankAccountSuffix: '6604',
    riskTolerance: 'MODERATE',
    investmentTier: 'STANDARD',
  },
  {
    fullName: 'Phạm Thị Hải Yến',
    gender: 'FEMALE',
    dob: '1989-12-20',
    phone: '+84946192837',
    role: 'INVESTOR',
    ekycStatus: 'APPROVED',
    provinceCode: '048',
    serial: 318492,
    address: '215 Bạch Đằng, Phường Phước Ninh, Quận Hải Châu, Đà Nẵng',
    bankName: 'ACB',
    bankAccountSuffix: '3107',
    riskTolerance: 'CONSERVATIVE',
    investmentTier: 'STANDARD',
  },
  {
    fullName: 'Vũ Hoàng Nam',
    gender: 'MALE',
    dob: '1983-03-28',
    phone: '+84968273645',
    role: 'INVESTOR',
    ekycStatus: 'SUBMITTED',
    provinceCode: '001',
    serial: 174920,
    address: '58 Hoàng Đạo Thúy, Phường Trung Hòa, Quận Cầu Giấy, Hà Nội',
    bankName: 'BIDV',
    bankAccountSuffix: '9042',
    riskTolerance: 'AGGRESSIVE',
    investmentTier: 'PREMIUM',
  },
  {
    fullName: 'Đinh Thị Quỳnh Hoa',
    gender: 'FEMALE',
    dob: '1994-01-17',
    phone: '+84973918264',
    role: 'INVESTOR',
    ekycStatus: 'SUBMITTED',
    provinceCode: '079',
    serial: 551029,
    address: '142 Hai Bà Trưng, Phường Đa Kao, Quận 1, TP. Hồ Chí Minh',
    bankName: 'HD Bank',
    bankAccountSuffix: '7290',
    riskTolerance: 'MODERATE',
    investmentTier: 'STANDARD',
  },
  {
    fullName: 'Nguyễn Nhật Minh',
    gender: 'MALE',
    dob: '1996-11-06',
    phone: '+84985471928',
    role: 'INVESTOR',
    ekycStatus: 'SUBMITTED',
    provinceCode: '079',
    serial: 682910,
    address: '72 Nguyễn Văn Linh, Phường Tân Phong, Quận 7, TP. Hồ Chí Minh',
    bankName: 'MB Bank',
    bankAccountSuffix: '5183',
    riskTolerance: 'AGGRESSIVE',
    investmentTier: 'BASIC',
  },
  {
    fullName: 'Trịnh Thị Khánh Linh',
    gender: 'FEMALE',
    dob: '1990-07-24',
    phone: '+84326481957',
    role: 'INVESTOR',
    ekycStatus: 'SUBMITTED',
    provinceCode: '031',
    serial: 401928,
    address: '45 Điện Biên Phủ, Phường Minh Khai, Quận Hồng Bàng, Hải Phòng',
    bankName: 'VPBank',
    bankAccountSuffix: '2348',
    riskTolerance: 'CONSERVATIVE',
    investmentTier: 'BASIC',
  },
  {
    fullName: 'Hoàng Đình Trọng',
    gender: 'MALE',
    dob: '1980-05-03',
    phone: '+84708291736',
    role: 'INVESTOR',
    ekycStatus: 'SUBMITTED',
    provinceCode: '001',
    serial: 102938,
    address: '88 Láng Hạ, Phường Láng Hạ, Quận Đống Đa, Hà Nội',
    bankName: 'Techcombank',
    bankAccountSuffix: '9912',
    riskTolerance: 'MODERATE',
    investmentTier: 'PREMIUM',
  },
  {
    fullName: 'Phan Ngọc Diệp',
    gender: 'FEMALE',
    dob: '1993-08-15',
    phone: '+84839182746',
    role: 'INVESTOR',
    ekycStatus: 'SUBMITTED',
    provinceCode: '092',
    serial: 519204,
    address: '112 Hòa Bình, Phường An Cư, Quận Ninh Kiều, Cần Thơ',
    bankName: 'Vietcombank',
    bankAccountSuffix: '1405',
    riskTolerance: 'CONSERVATIVE',
    investmentTier: 'BASIC',
  },
  // ==================== 2 TÀI KHOẢN DEV CỐ ĐỊNH (0900000001 & 0900000002) ====================
  {
    fullName: 'Nguyễn Quang Huy',
    gender: 'MALE',
    dob: '1990-01-01',
    phone: '+84900000001',
    username: 'borrower',
    email: 'borrower@p2p.local',
    role: 'BORROWER',
    ekycStatus: 'APPROVED',
    seedSource: CANONICAL_SEED_SOURCE,
    provinceCode: '079',
    serial: 100001,
    address: '123 Nguyễn Huệ, Phường Bến Nghé, Quận 1, TP. Hồ Chí Minh',
    employmentStatus: 'EMPLOYED',
    employerName: 'Công ty TNHH Công nghệ PERA',
    monthlyIncome: 30_000_000,
    homeOwnership: 'RENT',
    employmentLengthYears: 5,
    creditScore: 700,
    debtGroup: 1,
  },
  {
    fullName: 'Lê Mẫn Nghi',
    gender: 'FEMALE',
    dob: '1990-02-02',
    phone: '+84900000002',
    username: 'investor',
    email: 'investor@p2p.local',
    role: 'INVESTOR',
    ekycStatus: 'APPROVED',
    seedSource: CANONICAL_SEED_SOURCE,
    provinceCode: '079',
    serial: 100002,
    address: '456 Lê Lợi, Phường Bến Thành, Quận 1, TP. Hồ Chí Minh',
    bankName: 'HD Bank',
    bankAccountSuffix: '0005',
    riskTolerance: 'MODERATE',
    investmentTier: 'STANDARD',
  },
];

function buildCustomerPayloads() {
  const usedUsernames = new Set();
  const baseTime = Date.now() - 45 * 24 * 60 * 60 * 1000;

  return CUSTOMER_TEMPLATES.map((item, idx) => {
    const birthYear = Number(item.dob.slice(0, 4));
    const citizenId = buildCitizenId(item.provinceCode, birthYear, item.gender, item.serial);
    const baseSlug = item.username ? item.username : slugifyVietnamese(item.fullName);
    let username = baseSlug;
    if (usedUsernames.has(username)) {
      username = `${baseSlug}.${idx + 1}`;
    }
    usedUsernames.add(username);

    const email = item.email ? item.email : `${username}@gmail.com`;
    const seedSource = item.seedSource ?? SEED_SOURCE;
    const createdAt = new Date(baseTime + idx * 32 * 60 * 60 * 1000);
    const issueYear = Math.min(2024, Math.max(2021, birthYear + 26));
    const issueDate = new Date(`${issueYear}-06-15T00:00:00.000Z`);
    const expiryDate = new Date(`${issueYear + 15}-06-15T00:00:00.000Z`);

    return {
      index: idx + 1,
      ...item,
      seedSource,
      username,
      email,
      citizenId,
      citizenIdMasked: maskCitizenId(citizenId),
      citizenIdHash: hashCitizenId(citizenId),
      dateOfBirth: new Date(`${item.dob}T00:00:00.000Z`),
      issueDate,
      expiryDate,
      createdAt,
    };
  });
}

function formatDateDdMmYyyy(date) {
  const dd = String(date.getUTCDate()).padStart(2, '0');
  const mm = String(date.getUTCMonth() + 1).padStart(2, '0');
  const yyyy = date.getUTCFullYear();
  return `${dd}/${mm}/${yyyy}`;
}

function generateDemoEkycImages(customers) {
  const eligible = customers.filter((c) => c.ekycStatus !== 'NOT_STARTED');
  if (eligible.length === 0) return new Map();

  const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'pera-ekyc-seed-'));
  const scriptPath = path.join(__dirname, 'generate-demo-ekyc-images.py');
  const inputPayload = eligible.map((c) => ({
    key: c.username,
    fullName: c.fullName,
    citizenIdMasked: c.citizenIdMasked,
    dobDisplay: formatDateDdMmYyyy(c.dateOfBirth),
    dobCompact: c.dob.replace(/-/g, ''),
    gender: c.gender,
    genderDisplay: c.gender === 'MALE' ? 'Nam' : 'Nữ',
    address: c.address,
    issueDateDisplay: formatDateDdMmYyyy(c.issueDate),
    expiryDateDisplay: formatDateDdMmYyyy(c.expiryDate),
    refCode: `SEED${String(c.index).padStart(3, '0')}`,
    ekycStatus: c.ekycStatus,
  }));

  try {
    execFileSync('python', [scriptPath, tmpDir], {
      input: JSON.stringify(inputPayload),
      stdio: ['pipe', 'pipe', 'pipe'],
    });

    const result = new Map();
    for (const c of eligible) {
      const dir = path.join(tmpDir, c.username);
      result.set(c.email, {
        FRONT: fs.readFileSync(path.join(dir, 'front.png')),
        BACK: fs.readFileSync(path.join(dir, 'back.png')),
        SELFIE: fs.readFileSync(path.join(dir, 'selfie.png')),
      });
    }
    return result;
  } finally {
    fs.rmSync(tmpDir, { force: true, recursive: true });
  }
}

function createMinioClient() {
  const endpoint = process.env.MINIO_ENDPOINT;
  const accessKeyId = process.env.MINIO_ACCESS_KEY;
  const secretAccessKey = process.env.MINIO_SECRET_KEY;
  const bucket = process.env.MINIO_EKYC_BUCKET || 'ekyc-private';

  if (!endpoint || !accessKeyId || !secretAccessKey) {
    throw new Error('MINIO_ENDPOINT, MINIO_ACCESS_KEY, and MINIO_SECRET_KEY are required in backend/.env (or pass --skip-images).');
  }

  const client = new S3Client({
    credentials: { accessKeyId, secretAccessKey },
    endpoint,
    forcePathStyle: true,
    region: 'us-east-1',
  });

  return { bucket, client };
}

async function ensureBucket(client, bucket) {
  try {
    await client.send(new HeadBucketCommand({ Bucket: bucket }));
  } catch (error) {
    const code = error && error.$metadata && error.$metadata.httpStatusCode;
    const name = error && error.name;
    if (code === 404 || name === 'NotFound' || name === 'NoSuchBucket') {
      await client.send(new CreateBucketCommand({ Bucket: bucket }));
      return;
    }
    throw error;
  }
}

async function main() {
  const { dryRun, force, password, skipImages } = parseArgs(process.argv.slice(2));

  if (process.env.NODE_ENV === 'production' && !force) {
    throw new Error('Refusing to seed demo customers when NODE_ENV=production (pass --force to override).');
  }

  const customers = buildCustomerPayloads();

  if (dryRun) {
    console.info(`[DRY-RUN] Prepared ${customers.length} realistic Vietnamese customers:`);
    console.table(
      customers.map((c) => ({
        '#': c.index,
        fullName: c.fullName,
        role: c.role,
        phone: c.phone,
        email: c.email,
        ekyc: c.ekycStatus,
        cccd: c.citizenIdMasked,
        images: !skipImages && c.ekycStatus !== 'NOT_STARTED' ? '3 PNGs planned' : 'none',
        detail:
          c.role === 'BORROWER'
            ? `${(c.monthlyIncome / 1_000_000).toFixed(1)}tr · CS ${c.creditScore}`
            : `${c.bankName} · ${c.investmentTier}`,
      })),
    );
    return;
  }

  const uri = process.env.MONGODB_URI;
  if (!uri) {
    throw new Error('MONGODB_URI is required (checked backend/.env)');
  }
  const dbName = process.env.MONGODB_DB_NAME || 'p2p_lending';

  const connection = await mongoose
    .createConnection(uri, {
      dbName,
      serverSelectionTimeoutMS: 10_000,
    })
    .asPromise();

  try {
    const db = connection.db;
    const smartOtpKey = process.env.SMART_OTP_ENCRYPTION_KEY;
    if (!smartOtpKey) {
      throw new Error('SMART_OTP_ENCRYPTION_KEY is required in backend/.env');
    }
    const usersCol = db.collection('users');
    const credsCol = db.collection('development_credentials');
    const smartOtpCol = db.collection('smart_otp_credentials');
    const fineractClientsCol = db.collection('fineract_clients');
    const savingsAccountsCol = db.collection('savings_accounts');
    const ekycCol = db.collection('ekyc_profiles');
    const ekycSessionsCol = db.collection('ekyc_sessions');
    const borrowerCol = db.collection('borrower_profiles');
    const investorCol = db.collection('investor_profiles');

    const existingUsers = await usersCol.find({
      $or: [
        { email: { $in: customers.map((c) => c.email) } },
        { phoneNumber: { $in: customers.map((c) => c.phone) } },
        { username: { $in: customers.map((c) => c.username) } },
      ],
    }).project({ id: 1, email: 1, phoneNumber: 1, username: 1, seedSource: 1, seedComplete: 1 }).toArray();
    const existingByEmail = new Map();
    for (const c of customers) {
      const matches = existingUsers.filter((user) =>
        user.email === c.email || user.phoneNumber === c.phone || user.username === c.username,
      );
      if (!matches.length) continue;
      const [existing] = matches;
      if (matches.length !== 1 || existing.seedSource !== c.seedSource ||
          existing.email !== c.email || existing.phoneNumber !== c.phone || existing.username !== c.username) {
        throw new Error(`Existing account conflicts with demo customer #${c.index}; no data was written.`);
      }
      existingByEmail.set(c.email, existing);
    }
    const pending = customers.filter((c) => !existingByEmail.get(c.email)?.seedComplete);
    if (!pending.length) {
      console.info(`All ${customers.length} demo customers already exist; no changes.`);
      return;
    }

    const imageBuffers = skipImages ? new Map() : generateDemoEkycImages(pending);
    const minio = imageBuffers.size ? createMinioClient() : null;
    if (minio) await ensureBucket(minio.client, minio.bucket);
    let insertedCount = 0;
    let updatedCount = 0;
    let uploadedImagesCount = 0;

    for (const c of pending) {
      const now = new Date();
      const existing = existingByEmail.get(c.email);

      const userId = existing ? existing.id : generateCanonicalId('usr');
      const userDoc = {
        username: c.username,
        phoneNumber: c.phone,
        email: c.email,
        fullName: c.fullName,
        dateOfBirth: c.dateOfBirth,
        gender: c.gender,
        status: 'ACTIVE',
        primaryRole: c.role,
        roles: [c.role],
        phoneVerified: true,
        emailVerified: true,
        enabled: true,
        ekycStatus: c.ekycStatus,
        transactionPinFailedAttempts: 0,
        transactionPinLockedUntil: null,
        deletedAt: null,
        updatedAt: now,
      };

      if (existing) {
        updatedCount += 1;
      } else {
        await usersCol.insertOne({
          id: userId,
          ...userDoc,
          seedSource: c.seedSource,
          seedComplete: false,
          transactionPinHash: hashPbkdf2(DEFAULT_PIN),
          firebaseUid: null,
          keycloakUserId: null,
          lastLoginAt: null,
          version: 0,
          securityVersion: 0,
          createdAt: c.createdAt,
        });
        insertedCount += 1;
      }

      await credsCol.updateOne(
        { userId },
        {
          $setOnInsert: { userId, passwordHash: hashPbkdf2(password), updatedAt: now, createdAt: c.createdAt },
        },
        { upsert: true },
      );

      await smartOtpCol.updateOne(
        { userId },
        {
          $setOnInsert: {
            id: generateCanonicalId('sotp'),
            userId,
            secretEncrypted: encryptAes256Gcm(generateTotpSecret(), smartOtpKey),
            digits: 6,
            period: 30,
            algorithm: 'SHA1',
            status: 'ACTIVE',
            activatedAt: c.createdAt,
            lastVerifiedAt: null,
            failedAttempts: 0,
            lastUsedTimeStep: null,
            lockedUntil: null,
            createdAt: c.createdAt,
            updatedAt: now,
          },
        },
        { upsert: true },
      );

      const simClientId = `dev-fineract-${userId}`;
      const simSavingsId = `dev-savings-${userId}`;
      const accountSuffix = String(c.index).padStart(4, '0');
      const simAccountNo = `0000${accountSuffix}`;

      await fineractClientsCol.updateOne(
        { userId },
        {
          $setOnInsert: {
            id: generateCanonicalId('fcli'),
            userId,
            clientId: simClientId,
            accountNo: `DEV-${userId.slice(4, 12)}`,
            externalId: userId,
            officeId: 1,
            status: 'ACTIVE',
            activatedAt: c.createdAt,
            syncStatus: 'SYNCED',
            lastSyncedAt: now,
            createdAt: c.createdAt,
            updatedAt: now,
          },
        },
        { upsert: true },
      );

      await savingsAccountsCol.updateOne(
        { userId, bankCode: 'HDB_SIM' },
        {
          $setOnInsert: {
            id: generateCanonicalId('sacc'),
            userId,
            fineractClientId: simClientId,
            fineractSavingsAccountId: simSavingsId,
            fineractProductId: 'dev-hdbp-vnd',
            savingsProductId: 'dev-hdbp-vnd',
            accountNo: simAccountNo,
            status: 'ACTIVE',
            activatedAt: c.createdAt,
            bankCode: 'HDB_SIM',
            bankName: 'HD Bank',
            currency: 'VND',
            provider: 'FINERACT_SIMULATION',
            isDefault: true,
            linkedAt: c.createdAt,
            lastSyncedAt: now,
            createdAt: c.createdAt,
            updatedAt: now,
          },
        },
        { upsert: true },
      );

      if (c.ekycStatus !== 'NOT_STARTED') {
        const existingEkyc = await ekycCol.findOne({ userId });
        const ekycId = existingEkyc ? existingEkyc.id : generateCanonicalId('ekyc');
        const providerSessionId = existingEkyc?.providerSessionId || `seed-ekyc-${userId}`;
        const ekycFields = {
          userId,
          provider: 'VNPT_EKYC_SANDBOX',
          providerSessionId,
          providerReferenceId: existingEkyc?.providerReferenceId || `ref-${c.index.toString().padStart(3, '0')}`,
          status: c.ekycStatus,
          documentType: 'CCCD',
          citizenIdMasked: c.citizenIdMasked,
          citizenIdHash: c.citizenIdHash,
          fullName: c.fullName.toUpperCase(),
          dateOfBirth: c.dateOfBirth,
          gender: c.gender === 'MALE' ? 'Nam' : 'Nữ',
          nationality: 'Việt Nam',
          permanentAddress: c.address,
          currentAddress: c.address,
          issueDate: c.issueDate,
          issuePlace: 'Cục Cảnh sát QLHC về TTXH',
          expiryDate: c.expiryDate,
          livenessResult: true,
          faceMatchScore: mongoose.Types.Decimal128.fromString('97.80'),
          rejectionCode: null,
          rejectionReason: null,
          updateRequestReason: c.ekycStatus === 'NEEDS_UPDATE' ? 'Hồ sơ mẫu cần bổ sung giấy tờ.' : null,
          submittedAt: c.createdAt,
          reviewedAt: ['APPROVED', 'NEEDS_UPDATE'].includes(c.ekycStatus) ? c.createdAt : null,
          approvedAt: c.ekycStatus === 'APPROVED' ? c.createdAt : null,
          consentAcceptedAt: c.createdAt,
          updatedAt: now,
        };

        if (!existingEkyc) {
          await ekycCol.insertOne({
            id: ekycId,
            publicId: ekycId,
            ...ekycFields,
            reviewerId: null,
            expiredAt: null,
            retryCount: 0,
            version: 0,
            createdAt: c.createdAt,
          });
        }

        const userImages = imageBuffers.get(c.email);
        if (minio && userImages) {
          const existingSession = await ekycSessionsCol.findOne({ profileId: ekycId });
          const sessionId = existingSession ? existingSession.id : generateCanonicalId('esess');
          const expiresAt = new Date(c.createdAt.getTime() + 24 * 3600 * 1000);
          const sessionFields = {
            profileId: ekycId,
            providerSessionId,
            status: existingEkyc?.status ?? c.ekycStatus,
            expiresAt,
            submittedAt: c.createdAt,
            updatedAt: now,
          };

          if (existingSession) {
            await ekycSessionsCol.updateOne({ _id: existingSession._id }, { $set: sessionFields });
          } else {
            await ekycSessionsCol.insertOne({
              id: sessionId,
              ...sessionFields,
              createdAt: c.createdAt,
            });
          }

          for (const side of ['FRONT', 'BACK', 'SELFIE']) {
            const buffer = userImages[side];
            const objectKey = `ekyc/${userId}/${sessionId}/${side.toLowerCase()}.png`;
            const checksum = crypto.createHash('sha256').update(buffer).digest('hex');
            const documentPath = `documents.${side}`;
            const existingDoc = (await ekycSessionsCol.findOne({ id: sessionId }))?.documents?.[side];
            if (existingDoc?.checksum === checksum && existingDoc.storageReference === objectKey) continue;

            await minio.client.send(
              new PutObjectCommand({
                Body: buffer,
                Bucket: minio.bucket,
                ContentLength: buffer.length,
                ContentType: 'image/png',
                Key: objectKey,
                Metadata: {
                  checksum,
                  sessionid: sessionId,
                  side,
                  userid: userId,
                },
              }),
            );
            uploadedImagesCount += 1;

            const docFields = {
              sessionId,
              side,
              storageReference: objectKey,
              checksum,
              contentType: 'image/png',
              fileSize: buffer.length,
              updatedAt: now,
            };

            await ekycSessionsCol.updateOne({ id: sessionId }, { $set: {
              [documentPath]: {
                id: existingDoc?.id ?? generateCanonicalId('edoc'),
                ...docFields,
                createdAt: existingDoc?.createdAt ?? c.createdAt,
              },
            } });
          }
        }
      }

      if (c.role === 'BORROWER') {
        const existingBorrower = await borrowerCol.findOne({ userId });
        const borrowerFields = {
          userId,
          identityCardNumber: c.citizenIdMasked,
          employmentStatus: c.employmentStatus,
          employerName: c.employerName,
          monthlyIncome: mongoose.Types.Decimal128.fromString(String(c.monthlyIncome)),
          homeOwnership: c.homeOwnership,
          employmentLengthYears: c.employmentLengthYears,
          hasPriorDefault: false,
          creditHistoryLengthYears: Math.max(1, c.employmentLengthYears),
          creditScore: c.creditScore,
          creditScoreUpdatedAt: now,
          debtGroup: c.debtGroup,
          updatedAt: now,
        };

        if (existingBorrower) {
          await borrowerCol.updateOne({ _id: existingBorrower._id }, { $set: borrowerFields });
        } else {
          await borrowerCol.insertOne({
            id: generateCanonicalId('bor'),
            ...borrowerFields,
            createdAt: c.createdAt,
          });
        }
      }

      if (c.role === 'INVESTOR') {
        const existingInvestor = await investorCol.findOne({ userId });
        const investorFields = {
          userId,
          bankAccount: `****${c.bankAccountSuffix}`,
          bankName: c.bankName,
          bankVerifiedAt: c.ekycStatus === 'APPROVED' ? c.createdAt : null,
          riskTolerance: c.riskTolerance,
          investmentTier: c.investmentTier,
          riskAssessmentAt: c.createdAt,
          updatedAt: now,
        };

        if (existingInvestor) {
          await investorCol.updateOne({ _id: existingInvestor._id }, { $set: investorFields });
        } else {
          await investorCol.insertOne({
            id: generateCanonicalId('invp'),
            ...investorFields,
            createdAt: c.createdAt,
          });
        }
      }
      await usersCol.updateOne({ id: userId, seedSource: c.seedSource }, { $set: { seedComplete: true } });
    }

    console.info(
      `Seeded ${pending.length} customers into "${dbName}" (inserted: ${insertedCount}, resumed: ${updatedCount}, skipped: ${customers.length - pending.length}, ekycImages: ${uploadedImagesCount}).`,
    );
    console.info(
      `Canonical Dev Accounts (password: ${password}, PIN: ${DEFAULT_PIN}): Borrower 0900000001 (${customers[30].email}) | Investor 0900000002 (${customers[31].email})`,
    );
    console.info(
      `Sample Demo Borrower: ${customers[0].email} (${customers[0].phone}) | Sample Demo Investor: ${customers[20].email} (${customers[20].phone})`,
    );
  } finally {
    await connection.close();
  }
}

void main().catch((error) => {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
});
