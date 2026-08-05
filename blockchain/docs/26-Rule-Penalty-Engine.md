# Rule Engine and Penalty Engine

## Scope and data boundary

The contract remains a proof/audit ledger. `borrowerRef`, `lenderRef` and all
document/evidence fields must be non-PII pseudonymous references or SHA-256
hashes. CCCD data, names, phone numbers, images, balances and source documents
remain off-chain.

Legacy transactions (`CreateLoan`, `UpdateLoanStatus`, `RecordFunding`, and
the existing read APIs) are preserved exactly for already deployed clients.
New workflows use `CreateLoanV2`, `ApproveLoan`, `RejectLoan`, `RepayLoan` and
the governance methods below.

## State model

| Key prefix | Purpose |
| --- | --- |
| `RULE_CONFIG:ACTIVE` | Versioned system limits used by all V2 validation. |
| `BORROWER:{borrowerRef}` | Pseudonymous KYC, score and borrowing restriction state. |
| `LOAN:{loanId}` | Latest loan world state; legacy and V2 records share this key. |
| `PENALTY_POLICY:{policyId}` | Auditor-maintained behavior and amounts for one penalty type. |
| `PENALTY:{penaltyId}` | Create-only, immutable applied-penalty record. |
| `REPAYMENT:{repaymentId}`, `TRANSFER:{transferId}`, `AUDIT:{auditId}` | Immutable proof records. |

`PutRuleConfig` has no hard-coded business defaults. An AuditorOrg identity
must put a configuration before the Rule Engine allows a V2 business write.
`PutPenaltyPolicy` supplies the fee, basis-point rate, credit-score reduction,
blacklist/freeze/default effects and late-payment condition. A policy type is a
string, so policies such as `LateFeePenalty`, `CreditScorePenalty`,
`BlacklistPenalty`, `FreezeBorrowPenalty` and `WarningPenalty` are configured
data, not a code change.

## Rule Engine

The contract delegates every check to a dedicated validator in
`lib/validators/loan-validators.js`, orchestrated by
`lib/rule/rule-engine.js`. It validates during proposal simulation, before the
endorsing peers produce endorsements. A failed validator returns an error;
Fabric discards its read/write set and no block is committed.

`CreateLoanV2` validates borrower existence, required KYC status, blacklist and
freeze status, configured maximum amount, configured interest range, due date
against Fabric transaction time, distinct lender/borrower references and the
absence of a defaulted loan. `Transfer` validates both parties, distinct
references and positive amount. `RepayLoan` validates ownership, open status
and positive/non-excess repayment. Approval, rejection and audit require an
`AuditorOrgMSP` invoker; approval/rejection also require `PENDING` state.

## Penalty Engine

`ApplyPenalty` is AuditorOrg-only and first loads the active rule configuration
and enabled policy. When `requiresLatePayment` is true, the deterministic
Fabric transaction timestamp must be on or after `dueDate + lateDays`.
The amount is `fixedAmount + outstandingPrincipal * rateBps / 10000`, bounded
by `maxPenaltyAmount`. It then writes a new `PENALTY:{penaltyId}` record and
updates only the current borrower/loan world state effects configured in that
policy. Existing penalty records are never overwritten or deleted.

Penalty history is available through `GetPenaltyHistory(penaltyId)`; loan and
borrower queries are `GetLoanPenalties(loanId)` and
`GetBorrowerPenalties(borrowerRef)`.

The penalty record includes its Fabric transaction ID. A chaincode invocation
cannot truthfully know its block number: ordering and block assignment occur
after endorsement. The REST gateway therefore returns the authoritative
`blockNumber` from the commit status together with `transactionId`; it does not
write a guessed block number back into an immutable penalty record.

## Events and logging

Fabric supports one chaincode event payload per transaction. The contract emits
`RuleValidated` for successful validation and `PenaltyApplied` for penalties.
The latter contains `domainEvents` with `PenaltyRecorded`, and conditionally
`LatePayment` and `LoanDefault`, so consumers receive every fact without
overwriting an earlier Fabric event. Chaincode logs include rule operations,
penalty amount, penalty ID and transaction ID. Failed proposals do not produce
durable events or ledger writes.

## Transaction sequence

```text
Client -> REST Gateway (fixed Fabric identity)
       -> proposal -> Rule Engine/validators -> endorsements from both peers
       -> ordering -> validation/commit -> CouchDB world state + ledger block
       -> Gateway returns transactionId and blockNumber

Auditor -> ApplyPenalty -> policy + late check -> immutable penalty write
        -> borrower/loan current-state effects -> commit -> PenaltyApplied event
```

## Deploy and verify

Run chaincode unit tests:

```bash
cd blockchain/chaincode/p2p-loan
npm test
```

For an existing network, package a Fabric lifecycle upgrade; do not reset a
ledger merely to deploy this change. The lifecycle sequence must increase:

```bash
cd blockchain
CC_VERSION=1.1 CC_SEQUENCE=2 bash network/scripts/deploy-chaincode.sh
```

For a fresh network, keep `CC_VERSION=1.0` and `CC_SEQUENCE=1` while starting
the network. Before business writes, use the protected Auditor REST gateway to
register real pseudonymous borrower references, put the approved RuleConfig and
put approved PenaltyPolicy records. No bootstrap transaction creates sample
borrowers, loans or penalties.
