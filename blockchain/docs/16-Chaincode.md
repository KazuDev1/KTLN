# 16. Chaincode: ứng dụng chạy trên peer

## Định nghĩa

Chaincode là package triển khai smart contract lên Fabric peer. Trong Node.js/TypeScript, contract class nhận `Context`; `ctx.stub` truy cập ledger API, `ctx.clientIdentity` đọc caller identity.

```text
NestJS Gateway.submitTransaction("CreateLoanProof", ...)
      -> chaincode contract CreateLoanProof(ctx, ...)
      -> ctx.stub.putState(key, bytes)
```

## Thành phần cần biết

| API | Nghĩa | NestJS analogy |
| --- | --- | --- |
| `ctx` | execution context | request-scoped context, nhưng deterministic |
| `ctx.stub` | ledger API | repository/unit-of-work |
| `getState` | đọc current key | repository findById |
| `putState` | ghi current key | save/update trong transaction |
| `deleteState` | xóa state | delete, history vẫn tồn tại |
| `getHistoryForKey` | audit history | audit repository |
| `setEvent` | emitted committed event | domain event, chỉ xử lý sau commit |

## Deterministic rule

Không gọi HTTP, database, `Math.random()`, `Date.now()` hay filesystem network trong chaincode. Hai endorsing peer phải trả cùng read/write set. Client đưa input canonical; chaincode validate input/state/policy.

## Composite key

Composite key hỗ trợ range query có thứ tự:

```ts
const key = ctx.stub.createCompositeKey('repayment~loan', [loanId, repaymentId]);
```

Ví dụ: list repayment proof của loan bằng partial composite key. Đây là lựa chọn tốt cho transaction logic hơn rich query không index.

## Private Data và Event

Private data collection cho phép subset org giữ value private; hash của private write vẫn phục vụ verification. Nó không phải shortcut để lưu CCCD: retention, legal basis và peer member vẫn phải được thiết kế. `setEvent` gửi event cùng transaction; NestJS listener idempotent cập nhật projection/notification.

## P2P contract boundary

Chaincode quản lý proof/status transition. Nó không:

- gọi eKYC Flask service;
- tính balance wallet từ database;
- gọi bank transfer;
- phát OTP hoặc xử lý password.

Các action đó nằm backend; chaincode chỉ nhận immutable reference/hash hợp lệ.

## FAQ / lỗi

**Có thể dùng ORM?** Không cho state logic; dùng Fabric stub API.

**Có thể import npm package?** Có package deterministic, audited; tránh dependency thực hiện I/O/time/random hidden.

**Event đảm bảo exactly-once?** Không ở consumer; lưu transaction id/idempotency key.

## Tổng kết

Chaincode là core rule nhỏ và deterministic. [20-Lifecycle](20-Fabric-Lifecycle.md) giải thích cách deploy; [22-CRUD](22-CRUD-Example.md) có code hoàn chỉnh.
