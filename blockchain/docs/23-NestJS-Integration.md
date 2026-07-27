# 23. Tích hợp Hyperledger Fabric với NestJS

## Nguyên tắc kiến trúc

Đặt Fabric sau một port/interface. Domain không import SDK Fabric trực tiếp; chỉ infrastructure adapter biết Gateway/connection profile/certificate.

```text
LoanApplicationService
      -> LedgerProofPort
          -> FabricLedgerProofAdapter
              -> Fabric Gateway -> peer -> chaincode
```

## Module layout đề xuất

```text
backend/src/integrations/fabric/
  fabric.module.ts
  fabric-gateway.service.ts
  fabric-ledger-proof.adapter.ts
  fabric.config.ts
  dto/
backend/src/modules/loans/
  ports/ledger-proof.port.ts
  services/loan-proof.service.ts
```

## Port

```ts
export const LEDGER_PROOF_PORT = Symbol('LEDGER_PROOF_PORT');
export interface LedgerProofPort {
  createLoanProof(input: {
    loanId: string; termsHash: string; idempotencyKey: string;
  }): Promise<{ transactionId: string }>;
  readLoanProof(loanId: string): Promise<unknown | null>;
}
```

## Gateway service skeleton

```ts
@Injectable()
export class FabricLedgerProofAdapter implements LedgerProofPort {
  constructor(private readonly gateway: FabricGatewayService) {}

  async createLoanProof(input: LoanProofInput) {
    const contract = await this.gateway.getContract('p2p-audit', 'loanproof');
    const tx = contract.createTransaction('CreateLoanProof');
    tx.setTransient({ idempotency: Buffer.from(input.idempotencyKey) });
    await tx.submit(input.loanId, input.termsHash);
    return { transactionId: tx.getTransactionId() };
  }
}
```

SDK method names depend on Fabric Gateway version. Keep one integration package, pin version, write a smoke test against your local network.

## Config and secret management

```env
LEDGER_PROVIDER=development # development | fabric
FABRIC_CHANNEL=p2p-audit
FABRIC_CHAINCODE=loanproof
FABRIC_GATEWAY_ENDPOINT=peer0.platform.example:7051
FABRIC_MSP_ID=PlatformMSP
FABRIC_CERT_PATH=/run/secrets/fabric-cert.pem
FABRIC_KEY_PATH=/run/secrets/fabric-key.pem
```

Never expose these variables to Expo (`EXPO_PUBLIC_*`) or commit key material. Validate production config at startup like current backend validates integration config.

## Outbox pattern

PostgreSQL and Fabric have no shared ACID transaction. Use a local DB transaction to save loan change plus `ledger_outbox` row. Worker submits idempotently; after commit marks outbox complete and records Fabric transaction id.

```text
DB transaction: loan APPROVED + outbox PENDING
worker: submit Fabric proof
commit event: outbox COMMITTED, proof tx id saved
retry: same idempotency/business key, never duplicate logical proof
```

If regulatory/business policy says no approval without ledger proof, keep API result `PENDING_BLOCKCHAIN` until worker commits; do not pretend synchronous distributed atomicity.

## Controller/service rule

```ts
@Post(':loanId/approve')
@RequireApprovedEkyc()
approve(@Param('loanId') loanId: string, @CurrentUser() user: AuthenticatedUser) {
  return this.loanApplicationService.approve(loanId, user.id);
}
```

Controller handles HTTP/auth. Service executes PostgreSQL business workflow/outbox. Adapter communicates Fabric. Chaincode checks ledger state/policy. Each layer has independent tests.

## Event consumer

Listen after commit; store `transactionId` in a unique table. Consumer must tolerate duplicate delivery/restart and recompute/read chain state if uncertain. Never perform bank payment just because an untrusted event payload arrived.

## FAQ / best practice

**Mock Fabric in unit test?** Yes: inject development adapter. Use real local network for integration test.

**Call chaincode inside Prisma transaction?** No; network latency/failure makes DB transaction fragile. Use outbox.

**Who owns identity?** Service identity per backend deployment/environment; map app actor into auditable proof metadata only after authorization.

## Tổng kết

NestJS is the safe boundary for mobile, database and secrets; Fabric is a ledger adapter. Apply it to the project through [24](24-P2P-Lending-Architecture.md).
