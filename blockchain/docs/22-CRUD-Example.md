# 22. CRUD Example: LoanProof chaincode nhỏ nhưng đúng hướng

> Đây là ví dụ học tập. Tên package/API có thể thay đổi theo Fabric version; kiểm tra documentation version đang dùng trước khi chạy production.

## Data model

```ts
type LoanProof = {
  docType: 'loanProof';
  loanId: string;
  schemaVersion: 1;
  status: 'CREATED' | 'APPROVED' | 'SETTLED';
  termsHash: string;
  updatedByMsp: string;
};
```

Không có fullName, CCCD, phone, address, image URL hay raw contract. `termsHash` trỏ tới canonical payload off-chain.

## Chaincode code minh họa

```ts
import { Context, Contract } from 'fabric-contract-api';

export class LoanProofContract extends Contract {
  async CreateLoanProof(
    ctx: Context,
    loanId: string,
    termsHash: string,
  ): Promise<string> {
    const key = `loanProof:${loanId}`;
    if (await this.exists(ctx, key)) throw new Error('Loan proof already exists');
    if (!/^sha256:[0-9a-f]{64}$/.test(termsHash)) throw new Error('Invalid hash');

    const proof = {
      docType: 'loanProof', loanId, schemaVersion: 1,
      status: 'CREATED', termsHash,
      updatedByMsp: ctx.clientIdentity.getMSPID(),
    };
    await ctx.stub.putState(key, Buffer.from(JSON.stringify(proof)));
    ctx.stub.setEvent('LoanProofCreated', Buffer.from(JSON.stringify({ loanId })));
    return JSON.stringify(proof);
  }

  async ReadLoanProof(ctx: Context, loanId: string): Promise<string> {
    const bytes = await ctx.stub.getState(`loanProof:${loanId}`);
    if (!bytes?.length) throw new Error('Loan proof not found');
    return bytes.toString();
  }

  async ApproveLoanProof(ctx: Context, loanId: string): Promise<string> {
    const proof = JSON.parse(await this.ReadLoanProof(ctx, loanId)) as LoanProof;
    if (proof.status !== 'CREATED') throw new Error('Invalid state transition');
    proof.status = 'APPROVED';
    proof.updatedByMsp = ctx.clientIdentity.getMSPID();
    await ctx.stub.putState(`loanProof:${loanId}`, Buffer.from(JSON.stringify(proof)));
    return JSON.stringify(proof);
  }

  async DeleteLoanProof(ctx: Context, loanId: string): Promise<void> {
    await ctx.stub.deleteState(`loanProof:${loanId}`);
  }

  private async exists(ctx: Context, key: string): Promise<boolean> {
    return (await ctx.stub.getState(key)).length > 0;
  }
}
```

## Flow CRUD

```text
Create: check key absent -> putState -> event
Read:   getState -> return JSON
Update: read -> validate state transition -> putState
Delete: deleteState -> history remains available
```

## History

```ts
const iterator = await ctx.stub.getHistoryForKey(`loanProof:${loanId}`);
// consume iterator fully; close it in finally
```

History is useful for audit/reconciliation, not mobile timeline hot query. Build a PostgreSQL projection for UI if needed.

## Test cases bắt buộc

| Case | Expected |
| --- | --- |
| Create valid proof | state CREATED, event emitted |
| Create duplicate | error, no overwrite |
| Hash invalid | error |
| Approve CREATED | state APPROVED |
| Approve APPROVED | error |
| Different MSP lacks policy | endorsement/authorization denied |

## P2P extension

Thay `ApproveLoanProof` bằng `RecordRepaymentProof(loanId, repaymentId, hash)`. Dùng composite key `repayment~loan`; amount/raw banking reference off-chain. State stores latest aggregate proof hash/count if really needed; database remains reporting source.

## Sai lầm thường gặp

- Dùng `Date.now()` trong proof update; pass timestamp as argument with validation.
- Không validate JSON/string/length from Gateway.
- Bỏ state transition, cho client gọi `SETTLED` từ bất cứ status.
- Đặt policy logic chỉ ở NestJS, làm peer chaincode có thể be invoked by another authorized client without rule.

## Tổng kết

CRUD chỉ là nền tảng. Production chaincode cần policy, private data decision, indexes, tests, lifecycle và monitoring. Tiếp tục [23-NestJS-Integration](23-NestJS-Integration.md).
