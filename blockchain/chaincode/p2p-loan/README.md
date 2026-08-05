# p2p-loan chaincode

`p2p-loan` is a deterministic JavaScript Fabric contract. It stores only loan workflow proofs and hashes: no PII, eKYC images, email, phone number, or account data is written to the ledger.

The state key is `LOAN:<loanId>`. Monetary fields are decimal-free positive integer strings; the contract uses `BigInt` for funding aggregation. The required endorsement policy is `AND('PlatformOrgMSP.peer','AuditorOrgMSP.peer')`.

The contract is the Fabric transaction boundary in `lib/loan-contract.js`.
Rule validation is orchestrated by `lib/rule/rule-engine.js`, while penalty
policy, calculation, application effects and penalty history are isolated in
`lib/penalty/penalty-engine.js`. The public transaction signatures remain on
`LoanContract`; this split does not change the ledger keys, events or Gateway
API.

Run unit tests after dependencies are installed:

```bash
npm test
```

World state contains the latest loan JSON. `GetLoanHistory` reads the immutable key history from the channel ledger; CouchDB is only the world-state database.
