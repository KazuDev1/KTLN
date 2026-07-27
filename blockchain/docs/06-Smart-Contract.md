# 06. Smart Contract: business rule chạy đồng nhất

## Định nghĩa

Smart contract là code định nghĩa state, transaction function và rule chuyển state. Trong Fabric, smart contract được triển khai trong **chaincode**, chạy ở peer, không phải hợp đồng pháp lý tự động có hiệu lực.

```text
HTTP controller -> NestJS service -> Gateway -> chaincode function -> ledger state
```

## Vì sao cần

- Đời sống: quy chế “chỉ kế toán trưởng và giám đốc cùng ký mới giải ngân”.
- Backend: service layer centralize rule thay vì mỗi controller tự SQL update.
- Fabric: chaincode bảo đảm peer độc lập simulate cùng rule; policy yêu cầu bên nào endorse.

## P2P Lending state machine

```text
CREATED -> APPROVED -> DISBURSED -> REPAYMENT_RECORDED -> SETTLED
                    \-> REJECTED
```

Chaincode phải từ chối `SETTLED` nếu chưa `DISBURSED`, từ chối amount âm, và kiểm tra caller organization/attribute. NestJS vẫn validate DTO, eKYC và dữ liệu off-chain trước khi gọi chaincode; validation ở hai lớp không trùng mục đích.

```ts
if (loan.status !== 'DISBURSED') {
  throw new Error('Loan must be disbursed before settlement');
}
loan.status = 'SETTLED';
await ctx.stub.putState(loanKey, Buffer.from(JSON.stringify(loan)));
```

## Determinism

Mọi peer endorse phải tạo cùng read/write set. Vì vậy không gọi `Date.now()`, random, REST payment gateway hay PostgreSQL trong chaincode. Client đưa timestamp/reference đã được policy; chaincode validate format/range.

## FAQ / sai lầm

**Chaincode thay NestJS?** Không. NestJS là API/orchestration/secret boundary; chaincode là shared deterministic rule.

**Smart contract tự chuyển tiền?** Nó ghi proof/state. Chuyển tiền ngân hàng vẫn qua payment/banking integration off-chain.

**Có thể sửa chaincode?** Có, qua lifecycle approval/commit; xem [20-Fabric-Lifecycle](20-Fabric-Lifecycle.md).

## Tổng kết

Smart contract là rule chạy chung, không phải nơi đặt mọi logic ứng dụng. Tiếp tục với [Hyperledger Fabric](07-Hyperledger-Fabric.md).
