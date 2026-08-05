# 18. Fabric Network: cấu hình một mạng hoàn chỉnh

## Network gồm gì?

Network là tập CA, organizations, peers, orderers, channel configuration, policies, TLS material, state databases và chaincode definitions. Docker compose chỉ là cách chạy local, không phải network design.

```text
org MSP + CA + peer + storage
           \        /
          channel/orderer/chaincode policy
```

## Local development checklist

1. Tạo CA/identity cho Org1, Org2, orderer admin.
2. Start orderer, peers, optional CouchDB bằng Docker.
3. Create channel `p2p-audit`, join peers, set anchor peers.
4. Package/install/approve/commit chaincode.
5. Enroll application identity, connect Gateway, run CRUD.

## Production concerns

- TLS/mTLS, certificate rotation, HSM/secret manager.
- Persistent volumes, backup ledger/state DB, disaster recovery test.
- Multiple orderer/peer availability zones; monitoring and logs.
- Governance process cho channel config/chaincode approval.

## P2P Lending topology starter

MVP có `PlatformOrg` và `LenderOrg`, mỗi org một peer, one Raft ordering cluster theo target resilience, `p2p-audit` channel, chaincode `loanproof`. Thêm BorrowerOrg chỉ khi có real operational owner.

## FAQ / lỗi

**Có thể copy crypto material sang mọi container?** Không; least privilege, mỗi node/app identity riêng.

**Một network cho dev/staging/prod?** Không; tách environment, CA, channel/network và secrets.

## Tổng kết

Network là sản phẩm vận hành, không chỉ source code. [19-Docker-Deployment](19-Docker-Deployment.md) nói rõ local deployment, [20](20-Fabric-Lifecycle.md) nói upgrade.
