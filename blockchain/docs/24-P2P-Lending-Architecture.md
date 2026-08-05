# 24. Kiến trúc Blockchain cho đồ án P2P Lending

## Quyết định cốt lõi

Không chuyển toàn bộ hệ thống hiện có sang blockchain. Backend NestJS + PostgreSQL tiếp tục sở hữu user, auth Firebase, eKYC, wallet, loan detail, payment integration và admin UI. Fabric bổ sung ledger proof/audit dùng chung khi nhiều bên cần xác minh.

```text
Mobile/Admin
     -> NestJS API
        -> PostgreSQL: PII, core workflow, read models, outbox
        -> MinIO: encrypted documents/images
        -> eKYC service: OCR/liveness
        -> Fabric: immutable shared loan/repayment/settlement proofs
        -> Fineract: financial core integration (when enabled)
```

## On-chain vs off-chain

| Dữ liệu | Nơi lưu | Lý do |
| --- | --- | --- |
| User, phone, email, CCCD | PostgreSQL | PII, update/delete policy |
| eKYC image/document | MinIO | large/private file |
| Full loan terms | PostgreSQL | query/reporting/business data |
| `termsHash`, loan ID opaque, status proof | Fabric | cross-party tamper evidence |
| Bank reference hash | Fabric + DB raw ref | reconciliation without exposing raw data |
| UI charts/portfolio | PostgreSQL projection | performance/filtering |

## Proof schema

```json
{
  "docType": "loanProof",
  "schemaVersion": 1,
  "loanId": "LN-0184",
  "eventType": "LOAN_APPROVED",
  "payloadHash": "sha256:...",
  "sourceRecordVersion": 12,
  "occurredAt": "2026-07-26T10:15:00.000Z"
}
```

`loanId` should be a random/internal id, not CCCD or phone. For future sharing outside PlatformOrg, consider a ledger-specific opaque identifier.

## Organization and policy MVP

```text
Channel p2p-audit
PlatformOrg peer: creates workflow proofs
LenderOrg peer: co-endorses investment/settlement proofs
Policy:
  CreateLoanProof: PlatformOrg
  Approve/SettleProof: PlatformOrg AND LenderOrg (when governance requires)
```

Choose policy based on actual legal/operational agreement. Requiring two orgs for every local UI action can make a student MVP unavailable; start with proof events where shared verification matters most.

## Consistency design

```text
1 PostgreSQL marks business action + inserts outbox atomically
2 Worker creates canonical payload/hash
3 Gateway submits proof using idempotency key
4 Commit listener records Fabric tx ID
5 Admin/auditor can verify DB payload hash == ledger hash
```

This is eventual consistency by design. A dashboard must display `Blockchain proof: pending/committed/failed`, never silently claim commitment.

## Threat model

Fabric helps if PlatformOrg database admin or one partner cannot be sole authority for cross-party history. It does not stop compromised backend from submitting false data; eKYC controls, approval policy, signatures and reconciliation still matter.

## FAQ / mistakes

**Why not store every repayment detail on chain?** Privacy, cost, replication, retention and query complexity.

**Why use Fabric if Platform operates all peers?** For learning/local audit it is valid, but production trust benefit appears only when independent orgs govern peers/policies.

**Can Fabric replace Fineract?** No. Fineract/core ledger and Fabric audit ledger serve different purposes.

## Tổng kết

Use Fabric as verifiable proof layer around the existing architecture. End-to-end event sequence is in [25](25-Blockchain-Flow-P2P.md).
