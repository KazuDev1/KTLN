# 25. Blockchain Flow cho P2P Lending

## End-to-end flow

```text
Create loan
  -> PostgreSQL loan CREATED
  -> canonical LoanCreated payload -> hash -> Fabric CreateLoanProof

Approve loan
  -> eKYC/risk/business checks off-chain
  -> PostgreSQL APPROVED + outbox
  -> hash approval snapshot -> Fabric ApproveLoanProof

Disburse/repay
  -> payment provider/Fineract response off-chain
  -> raw bank reference in DB
  -> hash receipt/reference -> Fabric RecordRepaymentProof

Settle
  -> DB verifies aggregate repayment
  -> Fabric SettleLoanProof
  -> auditor recomputes hashes when needed
```

## Create Loan

1. Mobile calls NestJS; JWT/eKYC guard validates user.
2. Backend creates `Loan` in PostgreSQL; no PII goes Fabric.
3. Backend writes outbox `LOAN_CREATED_PROOF` with source version.
4. Worker canonicalizes approved fields and hashes payload.
5. Gateway submit chaincode; commit transaction id saved.

If request is retried, idempotency key/source version prevents duplicate loan/proof. Chaincode rejects duplicate `loanProof:<id>`.

## Repayment

```text
Bank callback -> verify provider signature -> DB repayment RECEIVED
             -> outbox -> hash(receipt fields) -> Fabric proof
             -> committed event -> audit projection
```

Do not let chaincode call bank callback API. Do not mark payment settled merely because a client says so; Fabric proof should be made after trusted payment verification.

## Verification flow for auditor

```text
Auditor gets loan record (authorized)
 -> build exact canonical payload at sourceRecordVersion
 -> SHA-256
 -> evaluate Fabric ReadLoanProof / history
 -> compare hashes/status/transaction IDs
 -> report match or discrepancy
```

A mismatch proves the presented off-chain record is not the one that generated the recorded proof, but it does not identify who made the wrong input without additional controls/audit logs.

## State transitions

| Event | Off-chain precondition | On-chain proof state |
| --- | --- | --- |
| Created | valid application | CREATED |
| Approved | eKYC/risk/policy passed | APPROVED |
| Disbursed | payment confirmed | DISBURSED proof |
| Repayment | callback reconciled | repayment proof appended |
| Settled | aggregate balance zero | SETTLED |

Fabric chaincode revalidates ordering/status transition. PostgreSQL enforces rich domain rule and data ownership. Neither layer alone is enough.

## Operational flow

- Worker retries transient network errors with backoff and idempotency key.
- Admin sees pending/failed proof queue and can replay safely.
- Commit listener uses unique `(network, channel, transactionId)` record.
- Monitor proof lag, invalid transaction rate, peer/orderer health and certificate expiry.

## FAQ / new developer traps

**Can I write proof before DB commit?** No; you may anchor record that rolls back. Persist DB/outbox first.

**Can I re-hash current loan after edits?** Only if you know source version/event. Proofs must name event/version, otherwise audit is ambiguous.

**Can user delete loan?** Business deletion becomes cancellation/redaction policy; ledger history remains, so avoid PII from day one.

## Tá»•ng káº¿t

This flow gives the project a meaningful, bounded blockchain use case: independently verifiable milestones without sacrificing privacy or PostgreSQL ergonomics. Return to [README](../README.md) and implement only after the local CRUD + Gateway smoke tests pass.

