# 11. Channel: ledger riêng cho một nhóm tổ chức

## Định nghĩa

Channel là private communication domain trong Fabric: member của channel có ledger, policy, chaincode definition và block stream riêng. Channel không phải REST route, database schema hay user role.

```text
channel: p2p-audit
members: PlatformOrg, LenderOrg, BorrowerOrg
ledger:  one history/world state shared only by these members
```

## Vì sao cần

- Đời sống: một nhóm ký hợp đồng chung không tự động được xem hợp đồng của nhóm khác.
- Backend: giống tenant boundary mạnh hơn `organization_id`, vì peers ngoài channel không có block data.
- P2P: `p2p-audit` dùng cho proof chung; nếu chỉ Platform + một bank cần dữ liệu riêng, cân nhắc private data collection trước khi tạo quá nhiều channel.

## Thiết kế

Mỗi channel tăng operational cost: config, peer join, chaincode lifecycle, monitoring, backup. Bắt đầu một `p2p-audit` channel. Dùng ACL/state-based endorsement/private data cho trường hợp hẹp; không tạo channel per loan/user.

## FAQ / lỗi

**Channel có encrypt data?** Transport/storage có security, nhưng member peer giữ block; không đưa PII vào channel chỉ vì “private”.

**Mobile user có join channel?** Không. Backend service identity giao tiếp qua Gateway.

**Có thể move transaction giữa channel?** Không trực tiếp; dùng external integration/proof pattern.

## Tổng kết

Channel xác định ai cùng giữ ledger. Organization/member identity được giải thích ở [12](12-Organization.md) và [13](13-CA-MSP.md).
