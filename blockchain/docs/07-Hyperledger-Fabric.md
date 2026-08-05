# 07. Hyperledger Fabric

## Fabric là gì?

Hyperledger Fabric là permissioned blockchain framework. Mọi actor có identity X.509, organization có policy, và dữ liệu được chia theo channel/private data. Nó phù hợp hơn public chain khi P2P Lending có ngân hàng, platform, đối tác và yêu cầu kiểm soát quyền truy cập.

```text
Public chain: anyone can join, anonymous economics often matters
Fabric:       known organizations, certificates, endorsement policies
```

## Thành phần tối thiểu

| Thành phần | Vai trò NestJS tương tự | Vai trò thật |
| --- | --- | --- |
| Organization | bounded trust domain | Quản lý member/identity/policy |
| Peer | app worker + replicated DB | Endorse, validate, commit, giữ ledger |
| Orderer | ordered event pipeline | Tổng hợp/thứ tự transaction thành block |
| CA/MSP | IAM/PKI | Cấp và xác minh certificate |
| Channel | tenant/private topic | Ledger riêng giữa tập org |
| Chaincode | domain service | Rule deterministic trên ledger |

## Ví dụ P2P Lending

`PlatformOrg` tạo LoanProof; policy có thể yêu cầu peer của `PlatformOrg` và `LenderOrg` endorse trạng thái approval. `BorrowerOrg` chỉ thấy channel/collection được cấp quyền. Điều này khác với backend hiện tại, nơi PostgreSQL do một service sở hữu.

## Flow tối giản

```text
NestJS FabricAdapter
  -> Gateway (user certificate)
  -> peers endorse chaincode proposal
  -> orderer orders endorsed transaction
  -> peers validate policy + MVCC, then commit
```

## FAQ

**Fabric có mining không?** Không. Permissioned ordering/consensus không cần proof-of-work.

**Fabric có token không?** Không bắt buộc và đồ án này không cần token.

**Có một Fabric database không?** Không; mỗi peer giữ ledger copy, world state database local.

## Sai lầm và best practice

- Không gọi Fabric từ React Native: certificate/private key phải nằm server-side.
- Không dùng một organization giả làm tất cả bên nếu mục tiêu là trust đa bên; local demo có thể bắt đầu như vậy nhưng phải ghi rõ giới hạn.
- Chọn Fabric vì audit/shared governance, không phải vì muốn thay REST API.

## Tổng kết

Fabric là tập hợp network + identity + policy + ledger + chaincode. Đọc [08-Fabric-Architecture](08-Fabric-Architecture.md) để đặt các phần vào cùng kiến trúc.
