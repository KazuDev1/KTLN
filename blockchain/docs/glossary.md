# Glossary

| Term | Nghĩa ngắn | Đọc thêm |
| --- | --- | --- |
| Blockchain | append-only history linked by blocks | [01](01-Blockchain-Basic.md) |
| Hash | dấu vân tay một chiều của bytes | [02](02-Hash.md) |
| Transaction | command thay đổi ledger theo protocol | [03](03-Transaction.md) |
| Block | nhóm transaction được order | [04](04-Block.md) |
| Ledger | history + world state | [05](05-Ledger.md) |
| Smart contract | rule/state transition | [06](06-Smart-Contract.md) |
| Chaincode | package chạy contract trên peer | [16](16-Chaincode.md) |
| Peer | node giữ ledger, endorse/commit | [09](09-Peer.md) |
| Orderer | tạo thứ tự/block | [10](10-Orderer.md) |
| Channel | ledger riêng cho group org | [11](11-Channel.md) |
| Organization | trust/governance boundary | [12](12-Organization.md) |
| CA | cấp/revoke certificate | [13](13-CA-MSP.md) |
| MSP | xác minh membership org | [13](13-CA-MSP.md) |
| Endorsement | peer ký simulation result | [21](21-Transaction-Flow.md) |
| Endorsement policy | org/peer signatures required | [08](08-Fabric-Architecture.md) |
| World state | latest key/value at peer | [14](14-World-State.md) |
| CouchDB | JSON state DB/rich query option | [15](15-CouchDB.md) |
| MVCC | version validation chống write conflict | [03](03-Transaction.md) |
| Gateway | application client SDK entry | [17](17-Fabric-Gateway.md) |
| Evaluate | query without ledger write | [17](17-Fabric-Gateway.md) |
| Submit | invoke write transaction | [17](17-Fabric-Gateway.md) |
| Outbox | DB row for reliable async integration | [23](23-NestJS-Integration.md) |
| Canonical JSON | stable bytes before hashing | [02](02-Hash.md) |
| Private data collection | data visible to subset orgs | [16](16-Chaincode.md) |
