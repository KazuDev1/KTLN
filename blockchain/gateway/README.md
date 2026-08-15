# P2P Gateway

This client uses the current `@hyperledger/fabric-gateway` API and the cryptogen-created **PlatformOrg User1** identity. It connects over TLS to `peer0.platform.p2p.local` through localhost port 7051, waits for commit status, prints transaction ID and block number, and closes the gRPC connection after each command.

The document hash is SHA-256 of sorted-key canonical JSON. The fixture contains only synthetic references and no PII.

```bash
npm install
npm run create-loan
npm run read-loan
npm run verify-loan
npm run approve-loan
npm run loan-history
```

## REST gateway

The REST gateway is a thin, non-custodial transport layer over the same Fabric
Gateway contract API. It does not decide roles from an HTTP request. Start an
instance with the Platform identity for borrower/lender actions, and a separate
protected instance with the Auditor identity for governance, approval and
penalties:

```bash
# Platform actions: CreateLoanV2, Transfer, RepayLoan and read queries
FABRIC_GATEWAY_ORG=PlatformOrgMSP PORT=8088 npm run serve

# Auditor actions: rule configuration, borrower registration, approval,
# rejection, audit and penalty policy/application
FABRIC_GATEWAY_ORG=AuditorOrgMSP PORT=8089 npm run serve
```

The server returns `{ transactionId, blockNumber, result }` after every write
has committed. Place the auditor instance behind the platform's authenticated
admin boundary; never expose it publicly. Chaincode still verifies the calling
certificate MSP, so an incorrectly routed Platform request cannot perform an
auditor-only operation.

Endpoints:

| Method | Path | Chaincode transaction |
| --- | --- | --- |
| POST | `/api/v1/borrower` | `RegisterBorrower` |
| POST / GET | `/api/v1/rules` | `PutRuleConfig` / `GetRules` |
| POST | `/api/v1/penalty-policies` | `PutPenaltyPolicy` |
| POST | `/api/v1/penalty-policies/disable` | `DisablePenaltyPolicy` |
| POST | `/api/v1/loan` | `CreateLoanV2` |
| POST | `/api/v1/loan/application-submitted` | `RecordLoanApplicationSubmitted` |
| GET | `/api/v1/loan/{loanId}/application-submitted` | `GetLoanApplicationSubmitted` |
| POST | `/api/v1/loan/approve` | `ApproveLoan` |
| POST | `/api/v1/loan/reject` | `RejectLoan` |
| POST | `/api/v1/loan/repay` | `RepayLoan` |
| POST | `/api/v1/transfer` | `Transfer` |
| POST | `/api/v1/audit` | `AuditTransaction` |
| POST / GET | `/api/v1/penalties/apply`, `/api/v1/penalties` | `ApplyPenalty`, `GetPenalties` |
| GET | `/api/v1/loan/{loanId}/penalties` | `GetLoanPenalties` |
| GET | `/api/v1/borrower/{borrowerRef}/penalties` | `GetBorrowerPenalties` |
| GET | `/api/v1/penalty/{penaltyId}/history` | `GetPenaltyHistory` |

All write endpoints require only the fields of their corresponding chaincode
method. Monetary values are base-unit positive integer strings, boolean values
are passed as `true`/`false`, and references must be pseudonymous identifiers
or hashes: never send PII to this ledger.
