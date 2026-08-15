# Blockchain integration boundary

The current implementation uses Hyperledger Fabric 2.5.14. `p2p-loan` is a
JavaScript chaincode deployed as Fabric CCaaS and endorsed by both
`PlatformOrgMSP` and `AuditorOrgMSP` on `p2pchannel`. The NestJS backend reaches
it through the existing TLS Fabric REST Gateway; it does not hold wallets,
private keys or Fabric SDK objects.

## Ownership

```text
Mobile
  ↓ authenticated API
NestJS orchestration
  ↓ submit + Mongo state transition
Mongo Loan application (source of business state)
  ↓ best-effort, retryable evidence write
Fabric: LOAN_APPLICATION_SUBMITTED evidence
  ↓ later lifecycle remains off-chain orchestration
AI / Admin / Funding / Contract
  ↓ financial provisioning
Fineract loan account (financial source of truth)
  ↓ disbursement and repayments
Future Fabric audit events
```

Mongo remains authoritative for the application state and public UUID. Fineract
remains authoritative for the financial loan account, schedule, balances,
disbursement and repayments. Fabric stores immutable evidence only; it never
changes a Fineract balance or authorizes a payment.

## Implemented submission evidence

After a Mongo loan transitions to `SUBMITTED`, the backend derives a
deterministic pseudonymous `borrowerRef` (`sha256("borrower:" + borrowerId)`)
and an `applicationHash` over the accepted submission snapshot. The snapshot is
recursively canonical-serialized (sorted object keys, stable nested arrays and
ISO dates) before SHA-256, so JavaScript property insertion order cannot change
the hash. It includes the borrower-accepted product, amount, term, purpose,
server-derived expected disbursement date, accepted pricing and Fineract preview
snapshot; it excludes volatile workflow and audit fields such as `updatedAt`,
AI state and all blockchain mapping fields. It submits to the existing gateway
and then queries the deterministic evidence key through the same gateway.

```text
POST /api/v1/loan/application-submitted
→ RecordLoanApplicationSubmitted
```

The gateway also exposes `GET /api/v1/loan/:loanId/application-submitted`,
which evaluates `GetLoanApplicationSubmitted` without creating a new record.

The chaincode key is the deterministic composite key
`LOAN_APPLICATION_SUBMITTED:<loanPublicId>`. A retry with the same evidence
returns the original record (`idempotentReplay=true`) and does not create a
second ledger record. Before reuse, the backend verifies every canonical
on-chain field and `applicationHash`. A different hash for the same loan is an
integrity conflict and is never overwritten. If the Fabric commit succeeds but
the HTTP response/Mongo mapping is interrupted, the next retry queries the same
key and reconciles Mongo to `CONFIRMED`.

Exact fields written on-chain:

- `docType = loanApplicationEvidence`
- `eventType = LOAN_APPLICATION_SUBMITTED`
- `loanId` (the Mongo public UUID)
- `borrowerRef` (SHA-256 pseudonymous reference)
- `principalAmount` (positive integer string)
- `currency`
- `termMonths`
- `applicationHash` (SHA-256 canonical snapshot hash)
- `submittedAt`
- `recordedAt` (Fabric transaction timestamp)
- `txId`

No name, phone, citizen ID, address, eKYC image, token, password, bank
credential or other PII is accepted or written.

## Mongo mapping and failure semantics

The Loan document uses these audit-only fields:

- `blockchainStatus`: `NOT_RECORDED | PENDING | CONFIRMED | FAILED | SKIPPED`
- `blockchainEventId`: `LOAN_SUBMITTED:<loanPublicId>`
- `blockchainTxId`
- `blockchainBlockNumber`
- `blockchainRecordedAt`
- `blockchainLastError`

Mongo submission is not rolled back when Fabric is unavailable. The loan stays
`SUBMITTED`; the mapping becomes `FAILED` (or `SKIPPED` when the integration is
explicitly disabled). Retrying the same submit request finds the existing
submitted loan and retries only the evidence operation. A response interruption
after Fabric commit is safe because the deterministic chaincode key makes the
next retry idempotent. `blockchainLastError` stores only a sanitized stable
error code, never a gateway response body, credential or stack trace.

Enable the integration only when the local Fabric gateway is running:

```dotenv
BLOCKCHAIN_ENABLED=true
BLOCKCHAIN_GATEWAY_URL=http://localhost:8088
BLOCKCHAIN_REQUEST_TIMEOUT_MS=10000
```

The chaincode changed, so an existing network must be upgraded with a higher
sequence (`CC_VERSION=1.1`, `CC_SEQUENCE=2`). A fresh network uses those
defaults automatically.

## Future events

`LOAN_SUBMITTED` is implemented. The extension points are the same evidence
gateway/chaincode boundary, but the following events are not yet wired from
their business transitions: `AI_SCORING_COMPLETED`, `ADMIN_APPROVED`,
`ADMIN_REJECTED`, `FUNDING_COMPLETED`, `CONTRACT_CREATED`,
`FINERACT_LOAN_CREATED`, `DISBURSED`, `REPAYMENT_RECEIVED` and
`LOAN_COMPLETED`.
