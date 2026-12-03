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

The REST gateway is a thin transport layer over the Fabric Gateway contract
API. Each instance binds to `127.0.0.1` and filters write routes by its configured
Fabric identity. Every API route except `GET /health` requires an HTTP bearer
token of at least 32 characters. Configure a different token for each instance;
the Backend receives only the Platform instance token. Keep the values in a
secret manager or local environment, and do not put them in source control:

```bash
# Platform instance: use the same value as Backend BLOCKCHAIN_GATEWAY_AUTH_TOKEN
GATEWAY_AUTH_TOKEN="$PLATFORM_GATEWAY_TOKEN" FABRIC_GATEWAY_ORG=PlatformOrgMSP PORT=8088 npm run serve

# Auditor instance: use a separate value available only to its authorized caller
GATEWAY_AUTH_TOKEN="$AUDITOR_GATEWAY_TOKEN" FABRIC_GATEWAY_ORG=AuditorOrgMSP PORT=8089 npm run serve
```

The server returns `{ transactionId, blockNumber, result }` after every write
has committed. Missing or invalid caller credentials return `401`; missing or
too-short server token configuration fails closed with `503`. The health
endpoint remains unauthenticated, and the server does not add CORS headers.
Bearer tokens travel in the `Authorization` header and never in URLs or logs.
The current Backend and Gateway topology uses loopback HTTP on one host; if they
move across a host or network boundary, use a protected private network and TLS
before sending the token.

Chaincode checks MSP identity directly. Platform-only writes are `CreateLoan`,
`CreateLoanV2`, `RecordLoanApplicationSubmitted`, `Transfer`, and `RepayLoan`.
Auditor-only writes remain borrower and rule management, loan approval/rejection,
audit, and penalty policy/application. The legacy lifecycle writes
`UpdateLoanStatus`, `RecordFunding`, `RecordDisbursement`, `RecordRepayment`, and
`SettleLoan` accept either configured consortium MSP. The checked-in legacy CLI
uses the Platform identity to set `APPROVED` with `UpdateLoanStatus`; this keeps
a direct-Fabric approval path outside the Auditor-only `ApproveLoan` transaction.
The REST API does not expose `UpdateLoanStatus`. Restricting that legacy
transition would change the CLI's current behavior and needs a separate policy
decision. All other MSPs are rejected from these lifecycle writes. Read
transaction behavior is unchanged.

`network/compose/compose-network.yaml` publishes peer, orderer, and CouchDB ports
on host loopback. Containers still use the Fabric Docker network and service
aliases; the host-run Gateway can reach peers through `localhost:7051` and
`localhost:8051`. The local Compose file reads the CouchDB password from
`P2P_COUCHDB_PASSWORD`; its `.env.example` contains only a placeholder. Existing
volumes require the matching CouchDB account password. This is a local source
configuration only. Production network topology and production secret delivery
were not available for verification.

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
| POST | `/api/v1/workflow-events` | `RecordWorkflowEvent` |
| GET | `/api/v1/workflow-events/{aggregateType}/{aggregateId}` | `GetWorkflowEvents` |
| GET | `/api/v1/workflow-events/actor/{actorRef}` | `GetWorkflowEventsByActor` |
| GET | `/api/v1/workflow-events/subject/{subjectRef}` | `GetWorkflowEventsBySubject` |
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
Workflow events are restricted to an allowlist of event types and fields.
Backend calls hash actor and subject IDs before writing; query routes accept only
those hashes and are protected by the Gateway bearer token.

For Backend integration, set `BLOCKCHAIN_GATEWAY_URL` to the Platform Gateway
and configure `BLOCKCHAIN_GATEWAY_AUTH_TOKEN` with the same Platform token as
`GATEWAY_AUTH_TOKEN`. Keep the Auditor token separate. Enabling the Backend
integration without a valid token or Gateway URL fails environment validation.
Chaincode authorization source changes apply to a running Fabric network only
after an independently approved chaincode lifecycle upgrade.
