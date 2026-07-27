# 17. Fabric Gateway: cổng gọi network từ backend

## Định nghĩa

Fabric Gateway SDK là client API để ứng dụng kết nối peer gateway, ký transaction bằng identity và gọi contract. Gateway không phải API gateway HTTP; nó là adapter giữa NestJS service và Fabric network.

```text
Controller -> LoanProofService -> FabricGatewayService -> contract
```

## Evaluate vs Submit

```ts
const result = await contract.evaluateTransaction('GetLoanProof', loanId);
await contract.submitTransaction('CreateLoanProof', loanId, proofHash, payload);
```

`evaluate` không commit. `submit` phải handle endorsement/submit/commit errors, timeout và transaction id. Return từ submit không thay thế receipt commit nếu SDK/API flow tách phase.

## Identity connection profile

Gateway cần endpoint TLS, channel name, chaincode name và signer certificate/private key. Tất cả nằm backend config/secret storage; mobile chỉ nhận API result/proof id.

## P2P adapter interface

```ts
export interface LedgerProofPort {
  createLoanProof(input: LoanProofInput): Promise<{ transactionId: string }>;
  getLoanProof(loanId: string): Promise<LoanProof | null>;
}
```

NestJS domain service phụ thuộc `LedgerProofPort`, không phụ thuộc Fabric SDK. Điều này cho phép mock adapter trong test và rollout feature flag.

## Error policy

| Error | Xử lý |
| --- | --- |
| validation/endorsement denied | trả business error, không retry mù |
| transient network/timeout | retry idempotent command theo policy |
| commit invalid/MVCC | re-read, quyết định retry hoặc conflict |
| Fabric unavailable | outbox `PENDING_BLOCKCHAIN` hoặc fail closed |

## Sai lầm

- Mở một Gateway connection cho mỗi HTTP request không pool/cleanup.
- Log certificate/private key/payload PII.
- Coi transaction ID là business loan ID.

## Tổng kết

Gateway là repository adapter. Xem [23-NestJS-Integration](23-NestJS-Integration.md) cho module code và lifecycle connection.
