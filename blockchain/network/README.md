# P2P Fabric development network

This is an independently built Fabric 2.5.14 network, not a copy of `fabric-samples/test-network`.

```text
Gateway (PlatformOrg User1, TLS)
        |
 peer0.platform.p2p.local ---- endorsement ---- peer0.auditor.p2p.local
        |                                                |
   CouchDB platform                                  CouchDB auditor
        \---------------- Orderer0 (Raft) ----------------/
                              |
                         p2pchannel blocks
```

`PlatformOrg` represents P2P Lending thesis project; `AuditorOrg` independently endorses critical loan proofs; `OrdererOrg` orders transactions. The `p2p-loan` policy is `AND('PlatformOrgMSP.peer','AuditorOrgMSP.peer')`.

## Run

Use Git Bash on Windows (or a future WSL Ubuntu shell):

```bash
cd blockchain
bash scripts/start.sh
bash scripts/test-loan.sh
bash scripts/stop.sh
```

The scripts use `hyperledger/fabric-tools:2.5.14` in Docker, so no Fabric binary is installed on Windows. `cryptogen` creates disposable development MSP/TLS material in `network/organizations/`; it is not Fabric CA and must be replaced by CA enrollment, secret management, multiple orderers, monitoring, backups and production operations policies before production.

`p2p-loan` runs as Fabric CCaaS. This retains package/install/approve/readiness/commit lifecycle while avoiding the Docker Engine 29 API incompatibility of the Fabric 2.5 peer default Docker builder.

Generated crypto, artifacts, package archives, wallets and private keys are ignored by `blockchain/.gitignore`. Never put PII, eKYC images, phone, email, CCCD or account data on this ledger. World state is latest JSON in CouchDB; `GetLoanHistory` reads immutable Fabric ledger history.

```bash
bash network/scripts/verify-network.sh
docker logs -f p2p-peer0-platform
docker logs -f p2p-orderer0
# destructive only after typed confirmation:
bash scripts/reset.sh
```
