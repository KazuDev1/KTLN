# 09. Peer: node giữ sổ và thực thi chaincode

## Peer là gì?

Peer là node của một organization. Nó giữ ledger, world state và có thể execute chaincode proposal để endorse. Sau ordering, peer validate transaction rồi commit block.

```text
proposal -> peer simulates chaincode -> read/write set + signature
block    -> peer validates policy/MVCC -> ledger + world state
```

Peer không giống một NestJS instance stateless. Nó có dữ liệu replicated bền vững, certificate và nhiệm vụ protocol.

## Vì sao cần nhiều peer?

- Đời sống: mỗi bên giữ bản sổ đã ký thay vì xin một bên gửi ảnh chụp.
- Kỹ thuật: availability, independent endorsement, chống một database owner sửa audit.
- P2P: LenderOrg có peer riêng để tự xác minh proof platform submit.

## Endorsing và committing peer

Một peer có thể làm cả hai. Endorsing peer chạy chaincode khi nhận proposal; mọi committing peer validate block. Endorsement không phải “approve business bằng tay”; nó xác nhận peer đã chạy deterministic logic và ký result.

## NestJS analogy

| NestJS | Peer |
| --- | --- |
| Service executes business function | Chaincode executes simulation |
| Repository writes DB | peer commits write set |
| Horizontal replica | peer ledger replica, nhưng có protocol state |

## Lỗi thường gặp

- Gửi write transaction tới random peer mà không thỏa endorsement policy.
- Xóa volume peer trong local rồi nghĩ ledger còn; backup volume/certificate là bắt buộc.
- Đặt secret enrollment key trong repository/container image.

## Tổng kết

Peer là executor + validator + ledger holder. Để hiểu ai sắp thứ tự giữa peer, đọc [10-Orderer](10-Orderer.md).
