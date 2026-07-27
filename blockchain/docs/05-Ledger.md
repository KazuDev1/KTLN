# 05. Ledger: lịch sử bất biến và trạng thái hiện tại

## Định nghĩa

Fabric ledger có hai phần liên kết:

```text
Blockchain history (immutable blocks)  <-->  World state (latest key/value)
```

History trả lời “đã xảy ra gì theo thứ tự nào?”. World state trả lời “loan proof hiện tại là gì?” nhanh hơn.

## Ví dụ Loan

```text
History:
CREATE -> APPROVED -> DISBURSED -> REPAYMENT_RECORDED -> SETTLED

World state key: loanProof:LN-0184
value: { status: "SETTLED", latestRepaymentHash: "...", version: 5 }
```

Không có world state, query loan hiện tại phải replay mọi event/block; rất chậm. Không có history, không chứng minh được status đến từ đâu.

## So sánh backend

| Khái niệm | PostgreSQL | Fabric |
| --- | --- | --- |
| History | audit/event table tùy app | block ledger luôn có |
| Current data | table/index | world state key/value |
| Sửa data | `UPDATE` | transaction tạo state mới, history giữ lại |
| Ownership | một DB owner | channel member cùng maintain |

## P2P Lending decision

PostgreSQL vẫn là source cho dashboard, balance, PII và full loan detail. Ledger là source cho cross-party proof/audit. Đồng bộ bằng outbox/event handler sau commit, kèm idempotency key; không dùng distributed transaction giữa PostgreSQL và Fabric.

## FAQ và best practice

**World state là cache?** Không đơn thuần; nó là current state database được commit cùng ledger, nhưng có thể rebuild từ blockchain.

**Có cần lưu full loan trên ledger?** Không. Lưu proof nhỏ, stable, versioned.

**Có thể query history mọi lúc?** Có API history theo key, nhưng không dùng nó làm dashboard query hot path.

## Tổng kết

Ledger là history + world state. Chương [World State](14-World-State.md) và [CouchDB](15-CouchDB.md) đi sâu phần query; [Smart Contract](06-Smart-Contract.md) nói cách đổi state an toàn.
