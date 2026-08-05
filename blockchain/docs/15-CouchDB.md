# 15. CouchDB: truy vấn JSON cho world state

## CouchDB là gì trong Fabric?

Peer có thể dùng LevelDB hoặc CouchDB làm state database. CouchDB lưu JSON document và hỗ trợ rich query Mango; blockchain history vẫn ở peer ledger, không nằm trong CouchDB như source độc lập.

```text
chaincode putState(JSON) -> peer CouchDB world state
query selector/index      -> current matching documents
```

## Khi dùng

| Need | LevelDB | CouchDB |
| --- | --- | --- |
| Key lookup nhanh | Tốt | Tốt |
| JSON selector/field query | Hạn chế | Có |
| Operational overhead | Thấp | Cao hơn |
| P2P dashboard/filter proof | Có thể không đủ | Hợp lý nếu rich query thật sự cần |

Ví dụ đời sống: LevelDB như tủ hồ sơ theo mã; CouchDB như tủ có mục lục lọc theo trạng thái/ngày. PostgreSQL vẫn tốt hơn cho reporting phức tạp của app.

## Query example

```ts
const query = {
  selector: { docType: 'loanProof', status: 'APPROVED' },
  use_index: ['_design/loanProofIndex', 'byStatus'],
};
const iter = await ctx.stub.getQueryResult(JSON.stringify(query));
```

Rich query phải deterministic khi dùng trong read-only evaluate. Đừng dùng rich query kết quả thay đổi làm basis write transaction nếu endorsement peers có thể có index/data behavior khác; ưu tiên key/composite key cho transaction logic.

## P2P examples

1. Auditor tìm proof `status=PENDING_SETTLEMENT` trong channel.
2. Platform query theo `loanId`/`docType`; dashboard chính vẫn đọc PostgreSQL projection.

## Best practice / sai lầm

- Khai báo index trong chaincode metadata, không chờ query chậm mới thêm.
- Không truy vấn PII on-chain.
- Không coi CouchDB là service public; peer/chaincode controls access.
- Không sửa document trực tiếp qua CouchDB API.

## Tổng kết

CouchDB giúp JSON world-state query, không thay PostgreSQL. Xem [16-Chaincode](16-Chaincode.md) để dùng state DB đúng cách.
