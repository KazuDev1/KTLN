# Lá»™ trÃ¬nh Blockchain cho P2P Lending

ÄÃ¢y lÃ  giÃ¡o trÃ¬nh thá»±c hÃ nh dÃ nh cho Backend Developer Ä‘Ã£ quen NestJS, React Native vÃ  cÆ¡ sá»Ÿ dá»¯ liá»‡u quan há»‡ nhÆ°ng chÆ°a tá»«ng xÃ¢y dá»±ng Blockchain. Má»¥c tiÃªu khÃ´ng pháº£i biáº¿n má»i dá»¯ liá»‡u thÃ nh on-chain. Má»¥c tiÃªu lÃ  hiá»ƒu lÃºc nÃ o cáº§n má»™t sá»• cÃ¡i dÃ¹ng chung, cÃ¡ch Hyperledger Fabric báº£o vá»‡ dá»¯ liá»‡u vÃ  cÃ¡ch tÃ­ch há»£p nÃ³ vÃ o há»‡ thá»‘ng P2P Lending hiá»‡n táº¡i.

> Pháº¡m vi: Hyperledger Fabric permissioned blockchain, chaincode TypeScript/Node.js vÃ  backend NestJS. KhÃ´ng dÃ¹ng cryptocurrency, public chain hoáº·c token Ä‘áº§u tÆ° trong Ä‘á»“ Ã¡n nÃ y.

## Káº¿t quáº£ sau khi há»c

Sau khi hoÃ n thÃ nh, báº¡n cÃ³ thá»ƒ:

- giáº£i thÃ­ch vÃ¬ sao PostgreSQL khÃ´ng tá»± Ä‘á»™ng trá»Ÿ thÃ nh Blockchain;
- thiáº¿t káº¿ má»™t network Fabric gá»“m tá»• chá»©c, peer, orderer, CA, channel vÃ  CouchDB;
- viáº¿t chaincode quáº£n lÃ½ `LoanProof`/`RepaymentProof` thay vÃ¬ Ä‘Æ°a dá»¯ liá»‡u Ä‘á»‹nh danh lÃªn chain;
- gá»i Fabric Gateway tá»« NestJS, xá»­ lÃ½ event vÃ  lá»—i transaction;
- váº­n hÃ nh network local báº±ng Docker, Ä‘Ã³ng gÃ³i vÃ  nÃ¢ng cáº¥p chaincode;
- thiáº¿t káº¿ audit trail kiá»ƒm chá»©ng Ä‘Æ°á»£c cho luá»“ng cho vay P2P.

## Báº£n Ä‘á»“ kiáº¿n thá»©c

```text
Backend/NestJS knowledge
        |
        +--> 01-06: blockchain primitives
        |
        +--> 07-15: Fabric and state model
        |
        +--> 16-22: chaincode and transaction execution
        |
        +--> 23-25: NestJS integration and this P2P Lending system
```

## Thá»© tá»± há»c Ä‘á» xuáº¥t

| NgÃ y | Äá»c | Má»¥c tiÃªu thá»±c hÃ nh |
| --- | --- | --- |
| 1 | [01](docs/01-Blockchain-Basic.md), [02](docs/02-Hash.md), [03](docs/03-Transaction.md), [04](docs/04-Block.md) | Tá»± táº¡o hash proof cho má»™t khoáº£n vay báº±ng Node.js. |
| 2 | [05](docs/05-Ledger.md), [06](docs/06-Smart-Contract.md), [07](docs/07-Hyperledger-Fabric.md) | PhÃ¢n biá»‡t database, ledger, smart contract vÃ  Fabric. |
| 3 | [08](docs/08-Fabric-Architecture.md) Ä‘áº¿n [13](docs/13-CA-MSP.md) | Váº½ network 2 tá»• chá»©c vÃ  mÃ´ táº£ identity. |
| 4 | [14](docs/14-World-State.md), [15](docs/15-CouchDB.md), [16](docs/16-Chaincode.md) | MÃ´ hÃ¬nh hÃ³a `LoanProof` vÃ  truy váº¥n CouchDB. |
| 5 | [17](docs/17-Fabric-Gateway.md) Ä‘áº¿n [22](docs/22-CRUD-Example.md) | Cháº¡y má»™t transaction CRUD vÃ  xem history. |
| 6 | [23](docs/23-NestJS-Integration.md), [24](docs/24-P2P-Lending-Architecture.md), [25](docs/25-Blockchain-Flow-P2P.md) | TÃ­ch há»£p adapter Fabric vÃ o backend P2P Lending. |

## Má»¥c lá»¥c Ä‘áº§y Ä‘á»§

### Pháº§n I â€” Ná»n táº£ng

1. [Blockchain cÆ¡ báº£n](docs/01-Blockchain-Basic.md)
2. [Hash](docs/02-Hash.md)
3. [Transaction](docs/03-Transaction.md)
4. [Block](docs/04-Block.md)
5. [Ledger](docs/05-Ledger.md)
6. [Smart Contract](docs/06-Smart-Contract.md)

### Pháº§n II â€” Hyperledger Fabric

7. [Hyperledger Fabric](docs/07-Hyperledger-Fabric.md)
8. [Fabric Architecture](docs/08-Fabric-Architecture.md)
9. [Peer](docs/09-Peer.md)
10. [Orderer](docs/10-Orderer.md)
11. [Channel](docs/11-Channel.md)
12. [Organization](docs/12-Organization.md)
13. [CA vÃ  MSP](docs/13-CA-MSP.md)
14. [World State](docs/14-World-State.md)
15. [CouchDB](docs/15-CouchDB.md)
16. [Chaincode](docs/16-Chaincode.md)
17. [Fabric Gateway](docs/17-Fabric-Gateway.md)
18. [Fabric Network](docs/18-Fabric-Network.md)
19. [Docker Deployment](docs/19-Docker-Deployment.md)
20. [Fabric Lifecycle](docs/20-Fabric-Lifecycle.md)
21. [Transaction Flow](docs/21-Transaction-Flow.md)
22. [CRUD Example](docs/22-CRUD-Example.md)

### Pháº§n III â€” á»¨ng dá»¥ng vÃ o Ä‘á»“ Ã¡n

23. [NestJS Integration](docs/23-NestJS-Integration.md)
24. [P2P Lending Architecture](docs/24-P2P-Lending-Architecture.md)
25. [Blockchain Flow P2P](docs/25-Blockchain-Flow-P2P.md)
26. [Glossary](docs/glossary.md)
27. [FAQ tá»•ng há»£p](docs/faq.md)

## Äiá»u kiá»‡n tiÃªn quyáº¿t

- Node.js/TypeScript, `async/await`, REST, Docker Compose vÃ  biáº¿n mÃ´i trÆ°á»ng.
- Kiáº¿n thá»©c database: transaction, index, migration vÃ  backup.
- KhÃ´ng cáº§n biáº¿t cryptography hoáº·c consensus trÆ°á»›c; cÃ¡c chÆ°Æ¡ng Ä‘áº§u giáº£i thÃ­ch theo gÃ³c nhÃ¬n backend.

## Quy Æ°á»›c vÃ­ dá»¥

VÃ­ dá»¥ xuyÃªn suá»‘t dÃ¹ng ba tá»• chá»©c logic:

```text
LenderOrg       : Ä‘áº¡i diá»‡n nhÃ  Ä‘áº§u tÆ°/cá»•ng Ä‘áº§u tÆ°
BorrowerOrg     : Ä‘áº¡i diá»‡n khÃ¡ch vay hoáº·c Ä‘á»‘i tÃ¡c phÃ¢n phá»‘i
PlatformOrg     : váº­n hÃ nh marketplace, eKYC, workflow

PostgreSQL      : PII, tÃ i khoáº£n, sá»‘ dÆ°, UI/query nghiá»‡p vá»¥
Fabric ledger   : proof hash, tráº¡ng thÃ¡i Ä‘Ã£ Ä‘Æ°á»£c cÃ¡c bÃªn Ä‘á»“ng thuáº­n, audit trail
MinIO           : tÃ i liá»‡u eKYC/biÃªn báº£n mÃ£ hÃ³a; ledger chá»‰ giá»¯ hash/reference
```

`PlatformOrg` khÃ´ng Ä‘Æ°á»£c xem lÃ  lÃ½ do Ä‘á»ƒ Ä‘Æ°a toÃ n bá»™ dá»¯ liá»‡u vÃ o blockchain. Náº¿u chá»‰ cÃ³ má»™t bÃªn tin cáº­y vÃ  khÃ´ng cÃ³ yÃªu cáº§u chia sáº»/Ä‘á»‘i soÃ¡t, PostgreSQL thÆ°á»ng Ä‘Æ¡n giáº£n hÆ¡n.

## CÃ¡ch Ä‘á»c má»—i chÆ°Æ¡ng

Má»—i chÆ°Æ¡ng Ä‘á»u cÃ³ Ä‘á»‹nh nghÄ©a, lÃ½ do tá»“n táº¡i, flow, vÃ­ dá»¥ Ä‘á»i sá»‘ng, vÃ­ dá»¥ code, Ã¡nh xáº¡ NestJS, vÃ­ dá»¥ P2P Lending, FAQ, best practice vÃ  lá»—i thÆ°á»ng gáº·p. CÃ¡c khÃ¡i niá»‡m cÃ³ link chÃ©o; khÃ´ng cáº§n nhá»› ngay má»i tá»« trong [glossary](docs/glossary.md).

## Quy táº¯c kiáº¿n trÃºc quan trá»ng

1. **KhÃ´ng lÆ°u PII on-chain.** CCCD, áº£nh, Ä‘á»‹a chá»‰, OTP, password hash vÃ  tÃ i liá»‡u eKYC náº±m ngoÃ i ledger.
2. **Hash khÃ´ng mÃ£ hÃ³a.** CÃ³ hash khÃ´ng Ä‘á»“ng nghÄ©a cÃ³ thá»ƒ khÃ´i phá»¥c dá»¯ liá»‡u hoáº·c che dá»¯ liá»‡u.
3. **Chaincode khÃ´ng gá»i REST/DB ngoÃ i.** Káº¿t quáº£ pháº£i deterministic trÃªn má»i peer.
4. **Fabric khÃ´ng thay PostgreSQL.** DÃ¹ng Fabric lÃ m shared proof/audit ledger; PostgreSQL phá»¥c vá»¥ transaction vÃ  read model.
5. **Event sau commit.** Chá»‰ cáº­p nháº­t read model/notification sau khi transaction Ä‘Ã£ commit.
6. **Identity lÃ  báº£o máº­t.** Private key, certificate, wallet vÃ  CA pháº£i Ä‘Æ°á»£c váº­n hÃ nh nhÆ° secret production.

## LiÃªn há»‡ NestJS nhanh

| NestJS | Hyperledger Fabric | Ã nghÄ©a |
| --- | --- | --- |
| Controller | API boundary | Nháº­n HTTP request, khÃ´ng gá»i chaincode trá»±c tiáº¿p tá»« UI. |
| Service | Fabric adapter/application service | Validate business rule off-chain, gá»i Gateway, xá»­ lÃ½ retry. |
| Repository | Gateway contract client | `evaluateTransaction`/`submitTransaction`. |
| PostgreSQL table | World state | Current state Ä‘á»ƒ query, nhÆ°ng semantics vÃ  consistency khÃ¡c nhau. |
| Migration | Chaincode lifecycle | Äá»u thay Ä‘á»•i kháº£ nÄƒng cá»§a há»‡ thá»‘ng, nhÆ°ng lifecycle cáº§n approval/commit Ä‘a tá»• chá»©c. |

## Khi bá»‹ káº¹t

- Tá»« vá»±ng: má»Ÿ [glossary](docs/glossary.md).
- CÃ¢u há»i thá»±c hÃ nh: má»Ÿ [faq](docs/faq.md).
- ChÆ°a hiá»ƒu má»™t transaction Ä‘i Ä‘Ã¢u: Ä‘á»c [21-Transaction-Flow](docs/21-Transaction-Flow.md).
- Chuáº©n bá»‹ code: báº¯t Ä‘áº§u tá»« [22-CRUD-Example](docs/22-CRUD-Example.md), sau Ä‘Ã³ [23-NestJS-Integration](docs/23-NestJS-Integration.md).

## Tá»•ng káº¿t

Há»c theo thá»© tá»±. Äá»«ng báº¯t Ä‘áº§u báº±ng Docker hay chaincode trÆ°á»›c khi hiá»ƒu hash, ledger vÃ  transaction flow. Vá»›i Ä‘á»“ Ã¡n nÃ y, success khÃ´ng pháº£i lÃ  â€œcÃ³ blockchainâ€, mÃ  lÃ  cÃ³ audit trail nhá», cÃ³ Ã­ch, báº£o máº­t vÃ  kiá»ƒm chá»©ng Ä‘Æ°á»£c.

