# 14. World State: ảnh chụp trạng thái hiện tại

## Định nghĩa

World state là key/value database cục bộ tại peer, phản ánh giá trị mới nhất sau các block đã commit. Blockchain history là timeline; world state là current projection có thể rebuild từ timeline.

```text
history: LoanCreated -> Approved -> Disbursed -> Repayment -> Settled
state:   loanProof:LN-0184 = { status: "SETTLED", version: 5 }
```

## Vì sao cần

Hai ví dụ đời sống: xem số dư hiện tại thay vì cộng mọi sao kê; xem trạng thái đơn hàng thay vì đọc toàn bộ email. Hai ví dụ code: materialized view/event projection; Redis cache khác ở chỗ world state là phần commit của peer ledger model chứ không phải cache tùy ý.

## API chaincode quan trọng

```ts
const bytes = await ctx.stub.getState(key);
await ctx.stub.putState(key, Buffer.from(JSON.stringify(value)));
await ctx.stub.deleteState(key);
```

Key nên namespaced: `loanProof:LN-0184`, `repaymentProof:RP-001`; không dùng key mơ hồ/PII. State JSON versioned để upgrade schema an toàn.

## P2P Lending

World state chỉ giữ proof snapshot tối thiểu:

```json
{
  "docType": "loanProof",
  "loanId": "LN-0184",
  "status": "APPROVED",
  "termsHash": "sha256:...",
  "updatedAt": "2026-07-26T00:00:00.000Z",
  "schemaVersion": 1
}
```

Full amount/borrower/eKYC document nằm PostgreSQL/MinIO, được hash/cross-reference.

## FAQ và lỗi

**Sửa trực tiếp CouchDB được không?** Tuyệt đối không. Nó làm ledger và state khác nhau; chỉ chaincode transaction thay đổi state.

**DeleteState xóa history?** Không; nó xóa current value, history vẫn ghi operation.

**World state có shared DB?** Mỗi peer có database riêng nhưng commit cùng write-set hợp lệ.

## Best practice

- Thiết kế deterministic JSON và key schema trước.
- Kiểm tra state transition trong chaincode, không tin UI.
- Dùng rich query có index khi state DB là CouchDB; xem [15](15-CouchDB.md).

## Tổng kết

World state giúp query current data, history giúp audit. Chương sau giải thích khi nào dùng CouchDB thay LevelDB.
