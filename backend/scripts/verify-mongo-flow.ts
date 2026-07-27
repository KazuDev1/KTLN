import 'dotenv/config';
import { randomInt, randomUUID } from 'crypto';
import { createConnection, Types } from 'mongoose';

interface ApiEnvelope<T> {
  data: T;
  success: boolean;
}

interface AuthData {
  accessToken: string;
  user: { id: string; role: string; status: string };
}

interface LoanData {
  id: string;
  status: string;
}

interface InvestmentData {
  id: string;
  loanId: string;
  status: string;
}

const baseUrl = process.env.BACKEND_BASE_URL ?? 'http://127.0.0.1:3000/api/v1';
const password = 'Password123!';

async function request<T>(
  path: string,
  options: {
    body?: Record<string, unknown>;
    method?: string;
    token?: string;
  } = {},
): Promise<T> {
  const response = await fetch(`${baseUrl}${path}`, {
    body: options.body ? JSON.stringify(options.body) : undefined,
    headers: {
      ...(options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.token
        ? { Authorization: `Bearer ${options.token}` }
        : {}),
    },
    method: options.method ?? (options.body ? 'POST' : 'GET'),
  });
  const payload = (await response.json()) as ApiEnvelope<T> & {
    error?: { message?: string };
  };
  if (!response.ok || !payload.success) {
    throw new Error(
      `${options.method ?? 'GET'} ${path} failed (${response.status}): ${
        payload.error?.message ?? 'unknown API error'
      }`,
    );
  }
  return payload.data;
}

async function registerAndLogin(
  phoneNumber: string,
  role: 'BORROWER' | 'INVESTOR',
): Promise<AuthData> {
  await request('/auth/register', {
    body: {
      acceptedPrivacyPolicy: true,
      acceptedTerms: true,
      confirmPassword: password,
      fullName: role === 'BORROWER' ? 'Mongo Borrower' : 'Mongo Investor',
      idempotencyKey: randomUUID(),
      otpCode: process.env.REGISTRATION_TEST_OTP ?? '123456',
      password,
      phoneNumber,
      role,
    },
  });
  return request<AuthData>('/auth/login', {
    body: { password, phoneNumber },
  });
}

async function approveEkyc(token: string): Promise<void> {
  const authenticated = { token };
  await request('/ekyc/sessions', { ...authenticated, method: 'POST' });
  await request('/ekyc/documents/front', {
    ...authenticated,
    body: { documentReference: `front-${randomUUID()}` },
  });
  await request('/ekyc/documents/back', {
    ...authenticated,
    body: { documentReference: `back-${randomUUID()}` },
  });
  await request('/ekyc/ocr', { ...authenticated, method: 'POST' });
  await request('/ekyc/selfie', {
    ...authenticated,
    body: { documentReference: `selfie-${randomUUID()}` },
  });
  await request('/ekyc/consent', {
    ...authenticated,
    body: { accepted: true },
  });
  await request('/ekyc/submit', { ...authenticated, method: 'POST' });
  await request('/ekyc/dev/outcome', {
    ...authenticated,
    body: { outcome: 'APPROVED' },
  });
}

async function main(): Promise<void> {
  const suffix = randomInt(10_000_000, 99_999_999).toString();
  const borrowerPhone = `03${suffix}`;
  const investorPhone = `09${suffix}`;
  const borrower = await registerAndLogin(borrowerPhone, 'BORROWER');
  const investor = await registerAndLogin(investorPhone, 'INVESTOR');
  await approveEkyc(borrower.accessToken);
  await approveEkyc(investor.accessToken);

  const loan = await request<LoanData>('/borrower/loans', {
    body: {
      amount: 1_000_000,
      purpose: 'MongoDB migration verification',
      termMonths: 12,
    },
    token: borrower.accessToken,
  });

  const connection = await createConnection(
    process.env.MONGODB_URI ??
      'mongodb://127.0.0.1:27017/p2p_lending',
    {
      dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
      serverSelectionTimeoutMS: 10_000,
    },
  ).asPromise();
  try {
    await connection.collection('loans').updateOne(
      { id: loan.id },
      {
        $set: {
          annualInterestRate: Types.Decimal128.fromString('12.0000'),
          approvedAt: new Date(),
          status: 'APPROVED',
        },
      },
    );

    const investment = await request<InvestmentData>(
      '/investor/investments',
      {
        body: { amount: 100_000, loanId: loan.id },
        token: investor.accessToken,
      },
    );
    const [storedLoan, storedInvestment] = await Promise.all([
      connection.collection('loans').findOne({ id: loan.id }),
      connection.collection('investments').findOne({ id: investment.id }),
    ]);
    console.info(
      JSON.stringify(
        {
          borrower: {
            id: borrower.user.id,
            role: borrower.user.role,
            status: borrower.user.status,
          },
          investment: {
            amount: storedInvestment?.amount?.toString(),
            id: investment.id,
            status: investment.status,
          },
          investor: {
            id: investor.user.id,
            role: investor.user.role,
            status: investor.user.status,
          },
          loan: {
            fundedAmount: storedLoan?.fundedAmount?.toString(),
            id: loan.id,
            status: storedLoan?.status,
          },
        },
        null,
        2,
      ),
    );
  } finally {
    await connection.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Flow failed');
  process.exitCode = 1;
});
