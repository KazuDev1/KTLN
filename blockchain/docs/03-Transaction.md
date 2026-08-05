# 03. Transaction: một thay đổi có quy tắc

## Định nghĩa

Transaction là yêu cầu thay đổi ledger: ai gửi, muốn đổi state nào, dùng function nào và có được policy cho phép không. Trong Fabric, transaction không commit ngay khi client gửi.

```text
Client -> proposal -> endorsing peers simulate -> endorsements
       -> orderer -> block -> peers validate -> commit
```

## Ví dụ đời sống và backend

- Chuyển tiền ngân hàng: request phải qua kiểm tra số dư/quyền rồi mới ghi sổ.
- Ký biên bản: mọi bên bắt buộc ký trước khi biên bản có hiệu lực.
- `POST /loans/:id/approve` là HTTP command; Fabric transaction là command đã được identity/policy xác thực và commit vào ledger.
- SQL transaction có ACID trong một database; Fabric transaction có endorsement, ordering và MVCC trên distributed ledger.

## P2P Lending

`CreateLoanProof(loanId, proofHash)` chỉ được gọi khi backend đã validate loan tồn tại và actor có quyền. Chaincode kiểm tra format, state transition và organization role; peer simulate write-set; sau commit mọi peer thấy cùng proof.

```text
NestJS validates JWT/eKYC
      -> generates canonical proof hash
      -> Gateway.submitTransaction(CreateLoanProof)
      -> committed event
      -> update PostgreSQL projection/audit status
```

## Evaluate và submit

| API | Khi dùng | Có thay đổi ledger? |
| --- | --- | --- |
| `evaluateTransaction` | Query proof/current state | Không |
| `submitTransaction` | Create/approve/repayment/settle proof | Có |

Không dùng submit để query: tốn block, tăng lịch sử vô ích. Không tin evaluate cho proof rằng state đã được commit sau đó; nếu cần atomic change hãy submit.

## MVCC conflict

Peer simulate trên phiên bản state hiện tại. Nếu transaction A và B cùng đọc `LoanProof:v3`, A commit thành v4 trước, B bị invalid khi validate vì read version cũ. Backend phải xử lý retry có kiểm soát, không mù quáng retry payment command.

## FAQ / lỗi mới

**Transaction successful từ Gateway nghĩa là xong?** Cần đợi commit status/event theo API Gateway; endorsement thành công chưa chắc commit.

**Có rollback block không?** Không theo kiểu SQL. Transaction invalid không thay state; business reversal là transaction mới.

**Tại sao chaincode không gọi payment API?** Các peer có thể execute nhiều lần; external side effect sẽ không deterministic.

## Tổng kết

Transaction là command có identity, policy, simulation, ordering và validation. Chương [Block](04-Block.md) mô tả cách các transaction được đóng gói thành lịch sử.
