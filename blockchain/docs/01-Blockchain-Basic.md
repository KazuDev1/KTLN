# 01. Blockchain cơ bản

## Định nghĩa

Blockchain là một sổ cái chỉ-ghi-thêm (append-only ledger) được nhiều node/organization duy trì theo cùng một thứ tự giao dịch. Mỗi block liên kết với block trước bằng hash; việc sửa lịch sử đòi hỏi làm lại các bằng chứng và được các thành viên chấp nhận.

Đây không phải “một database rất an toàn”. Database tối ưu cho một owner đọc/ghi nhanh. Blockchain tối ưu cho nhiều bên cần cùng nhìn thấy một lịch sử và không muốn một bên tự ý sửa lịch sử.

```text
Block 0            Block 1                    Block 2
[hash=aa] <----- [prev=aa, hash=bb] <------ [prev=bb, hash=cc]
```

## Vì sao cần

Hai ví dụ đời sống:

1. Ba công ty cùng ký biên bản giao nhận; mỗi công ty giữ một bản. Blockchain giống quyển sổ chung mà mọi bản sao phải đồng ý.
2. Sổ thu chi cá nhân chỉ cần một chủ sở hữu; dùng Blockchain cho nó thường tốn kém và thừa.

Hai ví dụ lập trình:

1. PostgreSQL audit table có DBA toàn quyền sửa; Fabric ledger cần endorsement/commit theo policy.
2. Event log Kafka lưu stream tốt nhưng không tự cung cấp identity, endorsement và immutable shared state như Fabric.

## Hoạt động ở mức đơn giản

```text
request -> validate -> propose transaction -> agree on result
        -> order -> package block -> validate -> commit on every peer
```

Trong public blockchain, bất kỳ ai có thể tham gia và consensus thường tốn tài nguyên. Hyperledger Fabric là permissioned: mọi participant dùng certificate, policy xác định ai được endorse/đọc/ghi.

## Ví dụ P2P Lending

Khi một khoản vay được phê duyệt, backend tạo canonical JSON chứa `loanId`, amount, timestamp, risk model version và hash tài liệu. Nó ghi **hash proof** lên Fabric. Nếu sau này có tranh chấp, bên kiểm toán tính lại hash từ dữ liệu gốc trong PostgreSQL/MinIO và so với ledger.

```text
Loan data in PostgreSQL/MinIO --SHA-256--> proof hash --submit--> Fabric
                                                |
                                      parties can independently verify
```

Không ghi CCCD, số tài khoản, ảnh eKYC hoặc password lên Fabric: data đó đã được replicate tới peer và rất khó xóa.

## So sánh với NestJS

| Câu hỏi | NestJS + PostgreSQL | Fabric |
| --- | --- | --- |
| Ai tin dữ liệu? | Tin owner database | Nhiều org theo policy |
| Có thể `UPDATE` lịch sử? | Có, nếu được quyền | Không sửa block cũ; tạo transaction mới |
| Read latency | Thấp | Thường cao hơn |
| Khi phù hợp | App một chủ | Đối soát/liên tổ chức |

## FAQ

**Blockchain có làm dữ liệu đúng không?** Không. Nó giúp chứng minh dữ liệu/transaction đã được ghi theo rule. Garbage in vẫn là garbage in.

**Có cần token/coin không?** Không. Fabric không cần cryptocurrency để chạy transaction.

**Có thể xóa dữ liệu không?** Có thể xóa current state tùy chaincode, nhưng lịch sử ledger vẫn là vấn đề vận hành/pháp lý; vì vậy không đưa PII lên chain.

## Sai lầm thường gặp

- Dùng blockchain chỉ vì “hiện đại”, trong khi PostgreSQL audit log đủ.
- Nhầm hash với encryption.
- Đưa toàn bộ JSON loan và tài liệu eKYC lên ledger.
- Để mobile app gọi peer trực tiếp thay vì qua backend.

## Best practice

- Viết rõ threat model: ai không tin ai, ai cần kiểm chứng gì.
- Thiết kế proof schema versioned trước khi viết chaincode.
- Bắt đầu một channel, một chaincode, một use case audit nhỏ.

## Tổng kết

Blockchain là cơ chế chia sẻ lịch sử đáng tin giữa nhiều bên, không phải replacement cho mọi database. Chương tiếp theo giải thích “keo” liên kết block: [Hash](02-Hash.md).
