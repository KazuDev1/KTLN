# 13. CA và MSP: identity là nền tảng bảo mật Fabric

## Định nghĩa

- **CA (Certificate Authority):** cấp/revoke certificate cho user, peer, orderer.
- **MSP (Membership Service Provider):** tập rule/certificate root cho phép Fabric xác định identity thuộc organization nào và policy có thỏa hay không.

```text
enroll user -> private key + X.509 certificate -> wallet
wallet identity -> Gateway signs proposal -> peer MSP verifies
```

## Ví dụ đời sống

- CA như cơ quan cấp thẻ; certificate là thẻ; MSP là cổng kiểm tra thẻ nào thuộc tổ chức nào.
- JWT auth backend xác minh issuer/key; Fabric identity dùng PKI/certificate và policy mạng.

## NestJS integration

Backend giữ service identity trong secret store/keystore. Controller không nhận private key từ mobile. Map authenticated app user sang Fabric action bằng backend authorization và audit metadata; không tạo Fabric certificate per mobile user trong MVP nếu không có governance/rotation plan.

## P2P Lending

Chaincode có thể dùng `ctx.clientIdentity.getMSPID()` để yêu cầu transaction từ `PlatformMSP`, và attribute certificate để phân biệt service role. Tuy nhiên, eKYC/user authorization vẫn thuộc backend domain; certificate không thay dữ liệu user database.

## Best practice

- Tách TLS CA và enrollment CA theo topology/security policy.
- Rotate/revoke certificate; audit enrollment/admin actions.
- Không commit private key, enrollment secret, wallet hoặc connection profile có secret.
- Production dùng HSM/secret manager khi threat model yêu cầu.

## FAQ / sai lầm

**Certificate là password?** Không. Private key phải bảo vệ như signing key; certificate có thể công khai.

**MSP là OAuth server?** Không; MSP xác minh membership trong Fabric, còn OAuth/JWT phục vụ application auth.

## Tổng kết

Không có identity đúng thì Gateway/peer policy không hoạt động. Sau khi hiểu identity, đọc [14-World-State](14-World-State.md) để xem dữ liệu peer lưu như thế nào.
