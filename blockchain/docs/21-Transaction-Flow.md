# 21. Transaction Flow: từ NestJS tới block commit

## Mục tiêu

Đây là flow quan trọng nhất của Fabric. Nếu bạn chỉ nhớ một sơ đồ, hãy nhớ: **proposal/endorsement khác ordering, và ordering khác validation/commit**.

```text
1 Client builds proposal
2 Endorsing peers simulate and sign result
3 Client sends endorsed transaction to orderer
4 Orderer orders into a block
5 Peers validate endorsement + MVCC
6 Valid transactions update ledger/world state
7 Gateway/client receives commit status/event
```

## Chi tiết từng bước

### 1. Backend tạo command

NestJS xác thực JWT/eKYC, load loan off-chain, canonicalize proof và tạo `idempotencyKey`. Nó không tin input client về `loanId`, status hay hash.

### 2. Proposal

Gateway dùng service certificate ký proposal `CreateLoanProof(loanId, proofHash, payload)`, gửi tới peer được chọn theo endorsement policy.

### 3. Simulation / endorsement

Peer chạy chaincode **không commit**. Nó đọc current state, tạo read-set/write-set và ký nếu result hợp lệ. Nếu hai endorsers có result khác nhau, client không thể tạo transaction hợp lệ.

### 4. Ordering

Client gửi endorsed envelope đến orderer. Orderer không rerun chaincode và không quyết định loan rule; nó tạo thứ tự/block cho channel.

### 5. Validation

Mỗi peer kiểm tra signature/endowment policy và MVCC version. Một tx có endorsement hợp lệ vẫn có thể invalid nếu state nó đọc đã bị tx khác thay đổi trước trong block/order.

### 6. Commit

Transaction valid cập nhật blockchain history và world state; invalid vẫn có record trong block nhưng không thay state. Đây là lý do listener phải đọc validation status.

### 7. Application projection

Backend/outbox listener nhận commit event, idempotently cập nhật `blockchainTransactionId`, status, audit log/notification. Không gửi “proof recorded” trước bước này.

## ASCII flow P2P

```text
Mobile -> POST /loans/LN1/approve
          NestJS: auth + DB validation + hash + outbox
                         |
                    Gateway signer
                         |
       +-----------------+------------------+
       |                                    |
 Platform peer simulate/sign          Lender peer simulate/sign
       +-----------------+------------------+
                         | endorsements
                      Orderer
                         | block #120
                      all peers validate/commit
                         |
              committed event -> NestJS projection
```

## So sánh Spring/NestJS transaction

| RDBMS `@Transactional` | Fabric transaction |
| --- | --- |
| Một DB coordinator | peer/orderer protocol |
| Lock/isolation engine | simulation read-set + MVCC validation |
| Rollback writes | invalid tx no state write; reversal is new tx |
| Commit result immediate local | wait commit across relevant peers |

## Failure matrix

| Điểm lỗi | Dữ liệu? | Hành động backend |
| --- | --- | --- |
| Before proposal | chưa on-chain | fail/retry request |
| Endorsement denied | chưa on-chain | show business/policy error |
| Timeout after submit | unknown | query commit by tx ID, do not blindly duplicate |
| MVCC invalid | block history invalid, no state | re-read and decide safe retry |
| Projection consumer down | chain committed | replay event/outbox idempotently |

## FAQ / sai lầm

**Có exactly-once HTTP request không?** Không. Dùng idempotency key ở PostgreSQL/chaincode state để withstand retry.

**Commit event bị mất thì sao?** Reconnect/replay/check transaction status; projection phải recoverable.

**Tại sao không await orderer là đủ?** Vì orderer acceptance không phải peer validation/commit.

## Tổng kết

Transaction flow là điều phối distributed system. Code CRUD ở [22](22-CRUD-Example.md); integration backend ở [23](23-NestJS-Integration.md).
