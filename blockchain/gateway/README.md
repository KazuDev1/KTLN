# P2P Gateway

This client uses the current `@hyperledger/fabric-gateway` API and the cryptogen-created **PlatformOrg User1** identity. It connects over TLS to `peer0.platform.p2p.local` through localhost port 7051, waits for commit status, prints transaction ID and block number, and closes the gRPC connection after each command.

The document hash is SHA-256 of sorted-key canonical JSON. The fixture contains only synthetic references and no PII.

```bash
npm install
npm run create-loan
npm run read-loan
npm run verify-loan
npm run approve-loan
npm run loan-history
```
