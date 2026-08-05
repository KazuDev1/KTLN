# 10. Orderer: xếp hàng transaction thành block

## Vai trò

Orderer nhận transaction đã endorsed, thiết lập thứ tự chung trong channel, batch thành block và phân phối block cho peer. Nó không chạy chaincode để xác nhận `LoanProof` hợp lệ theo business rule.

```text
100 endorsed tx arrive concurrently
         -> orderer chooses one order
         -> block #N
         -> all peers validate same ordered block
```

## Ví dụ đời sống

- Quầy lấy số thứ tự: quầy không quyết định hồ sơ hợp lệ, chỉ bảo đảm mọi người xử lý theo một thứ tự.
- Phòng văn thư: đóng tập hồ sơ đã kiểm tra, không thay người phê duyệt khoản vay.

## Consensus

Ordering service có thể chạy Raft để chịu lỗi node. Đừng đồng nhất Raft với endorsement: Raft đồng thuận thứ tự/availability của orderer; endorsement policy xác định peer/org nào phải ký transaction.

## P2P Lending

Nếu hai repayment proof đến cùng lúc cho cùng loan, ordering tạo thứ tự. Sau đó MVCC/state transition có thể làm một transaction invalid nếu cả hai dựa trên version cũ; backend phải đọc commit result thay vì chỉ tin response gửi proposal.

## FAQ

**Orderer có giữ world state?** Không theo vai trò application state như peer.

**Orderer có thể thay peer không?** Không; nó không endorse/commit chaincode state cho app.

**Tăng batch size luôn tốt?** Không. Batch lớn tăng throughput nhưng tăng latency; đo workload trước.

## Best practice

- Production dùng nhiều orderer/node theo fault tolerance target.
- Theo dõi block cut time, backlog và delivery lag.
- Không nhét payload lớn vào transaction; orderer phải phân phối chúng.

## Tổng kết

Orderer giải quyết thứ tự, peer giải quyết execution/validation. Transaction chỉ tồn tại trong phạm vi [Channel](11-Channel.md).
