# 20. Fabric Lifecycle: triển khai và nâng cấp chaincode đa tổ chức

## Định nghĩa

Fabric chaincode lifecycle yêu cầu package, install trên peer, approve definition bởi organization và commit definition vào channel. Đây là governance workflow, không phải `npm run deploy` của một service owner.

```text
package -> install peers -> approve org policies -> commit channel definition
                                                -> invoke chaincode
```

## Vì sao cần

Ví dụ đời sống: thay điều lệ chung cần các bên ký, không phải một dev tự push production. Ví dụ NestJS: database migration có review/backup; Fabric upgrade còn cần org approval phù hợp policy.

## Versioning

Chaincode version/sequence tăng khi definition thay đổi. Contract schema phải backward compatible hoặc có migration transaction. Không đổi enum/key/payload hash canonicalization mà không version field.

## P2P Lending upgrade scenario

`LoanProof v1` có `termsHash`; v2 thêm `riskModelHash`. Chaincode query đọc cả v1/v2, create mới v2; migration proof nếu business/audit yêu cầu. Approval checklist gồm PlatformOrg + LenderOrg, test network staging và rollback/runbook.

## Checklist

- Unit test deterministic contract.
- Integration test network + endorsement policy.
- Review data schema, indexes, private collection changes.
- Package hash verified; org approve exact package/definition.
- Monitor commit and post-upgrade transactions.

## Sai lầm

- Sửa chaincode source nhưng quên install/approve/commit.
- Mỗi org approve khác policy/sequence.
- Dùng lifecycle để hot-fix PII đã ghi on-chain; không thể xóa history như SQL migration.

## Tổng kết

Lifecycle biến code rule thành agreement network. Đọc [21-Transaction-Flow](21-Transaction-Flow.md) để thấy rule được thực thi lúc runtime ra sao.
