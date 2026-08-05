# 12. Organization: ranh giới tin cậy, không phải bảng role

## Định nghĩa

Organization trong Fabric là tập hợp identity, peer và policy được quản trị cùng nhau. Nó thường tương ứng pháp nhân/đơn vị vận hành độc lập có quyền kiểm soát hạ tầng và certificate riêng.

```text
PlatformOrg: Platform MSP, peer(s), CA(s)
LenderOrg:   Lender MSP, peer(s), CA(s)
```

## So sánh role

`BORROWER`, `INVESTOR`, `ADMIN` trong Prisma là role của user (`LENDER` chỉ còn là alias tương thích dữ liệu cũ). `LenderOrg` là một thành viên mạng có peer/certificate/policy. Một org có nhiều user role; một user không nên là org chỉ để gọi chaincode.

## Ví dụ P2P

- PlatformOrg vận hành marketplace và gửi workflow proof.
- LenderOrg độc lập kiểm chứng investment/settlement proof.
- BorrowerOrg chỉ thêm khi có đối tác pháp nhân thực sự cần node/quyền đồng quản trị.

## Governance questions

Trước khi tạo network, trả lời: ai vận hành peer? ai quay certificate? ai approve chaincode upgrade? ai chịu data retention? khi org rời network, backup/revocation xử lý thế nào?

## Lỗi thường gặp

- Tạo org cho từng khách hàng, làm network không vận hành nổi.
- Cho PlatformOrg một mình endorsement mọi proof rồi tuyên bố decentralized.
- Dùng organization name như authorization duy nhất; chaincode cần kiểm tra attribute/role khi cần.

## Tổng kết

Organization là trust/governance boundary. Identity được cấp bởi [CA-MSP](13-CA-MSP.md).
