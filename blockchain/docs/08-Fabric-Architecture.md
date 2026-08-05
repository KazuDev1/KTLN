# 08. Kiến trúc Hyperledger Fabric

## Bức tranh tổng thể

```text
                         +-------------------+
                         |  NestJS backend   |
                         | FabricGateway SDK |
                         +---------+---------+
                                   |
     +-----------------------------+-----------------------------+
     |                             |                             |
+----v-----+                 +-----v----+                  +-----v-----+
|Peer Org1 |<-- channel --->  |Peer Org2 |   orderer(s)     |Peer Org3 |
|ledger+DB |                 |ledger+DB |<---- ordering -->|ledger+DB |
+----------+                 +----------+                  +-----------+
     ^                             ^                             ^
    CA/MSP                         CA/MSP                         CA/MSP
```

## Layer và trách nhiệm

1. **Application layer:** mobile/admin gọi NestJS, xác thực JWT/eKYC, validate DTO.
2. **Gateway layer:** backend ký proposal với certificate, chọn channel/contract, wait commit.
3. **Peer layer:** execute chaincode simulation, endorse, validate/commit ledger.
4. **Ordering layer:** sắp thứ tự endorsed transaction, tạo block.
5. **Identity layer:** CA cấp certificate; MSP diễn giải identity/policy.

## P2P deployment đề xuất

| Org | Peer responsibility | Dữ liệu/proof nên endorse |
| --- | --- | --- |
| PlatformOrg | workflow/audit | create loan, eKYC-approved proof |
| LenderOrg | investment/settlement | investment, settlement proof |
| BorrowerOrg/Partner | borrower acknowledgement | consent/disbursement proof |

Không biến mỗi user thành organization; organization là legal/operational trust boundary, không phải role enum trong database.

## Flow diagram

```text
POST /loans/:id/proof
 -> Auth guard + PostgreSQL transaction/outbox
 -> Fabric adapter submits proof
 -> endorsements satisfy policy
 -> orderer block
 -> commit event
 -> projection marks blockchainProofCommitted=true
```

Nếu Fabric unavailable, chọn explicit policy: reject action nếu proof bắt buộc, hoặc giữ `PENDING_BLOCKCHAIN` trong outbox để retry. Không nói “đã blockchain” trước commit.

## FAQ / lỗi thường gặp

**Peer và orderer có thể cùng container?** Local demo được; production nên tách role, storage, availability.

**Có cần tất cả org online để query?** Gateway query một peer phù hợp, nhưng endorsement policy cho write có yêu cầu riêng.

**Architecture có thay database schema?** Có thêm proof/outbox/projection, không thay thế core relational tables.

## Tổng kết

Architecture phân tách API orchestration khỏi consensus/ledger. Các node được giải thích ở [09-Peer](09-Peer.md) và [10-Orderer](10-Orderer.md).
