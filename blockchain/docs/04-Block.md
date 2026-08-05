# 04. Block: gói lịch sử đã được sắp thứ tự

## Định nghĩa và flow

Block chứa một nhóm transaction đã được orderer sắp thứ tự, metadata và hash/link tới lịch sử trước. Peer validate từng transaction trong block rồi commit block vào ledger.

```text
tx1 tx2 tx3 -> orderer -> [block #42 | previous hash | data hash]
                               |
                         every peer validates and commits
```

Orderer **không** chạy business chaincode để quyết định loan hợp lệ. Endorsing peer simulate; orderer chịu trách nhiệm thứ tự/batching; committing peer validate policy/MVCC.

## Ví dụ

- Đời sống: nhân viên văn thư gom 100 hồ sơ đã ký rồi đánh số tập; không tự quyết nội dung hồ sơ.
- NestJS: batch job gom event khác với block vì batch job không tự có distributed validation/ledger link.
- P2P: một block có thể chứa `CreateLoanProof`, `RecordRepaymentProof`, `SettleLoanProof` của nhiều loan, không phải một block/loan.

## Vì sao block quan trọng

Block tạo thứ tự toàn cục trong channel. Khi 100 repayment đến cùng lúc, thứ tự này tránh mỗi peer áp dụng khác nhau. Block cũng làm replication hiệu quả hơn từng node tự chọn transaction order.

## Sai lầm thường gặp

- Nghĩ orderer là database hoặc nơi lưu world state.
- Cho rằng block time là nghiệp vụ source of truth cho giờ thanh toán; dùng backend/bank timestamp đã quy ước và lưu proof.
- Tìm trực tiếp block trong UI; UI nên query read model hoặc Gateway query phù hợp.

## Tổng kết

Block là container lịch sử; ledger gồm block history và current state. Đọc [Ledger](05-Ledger.md) tiếp theo.
