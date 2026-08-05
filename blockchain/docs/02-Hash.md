# 02. Hash: dấu vân tay của dữ liệu

## Định nghĩa

Hash function biến input bất kỳ thành chuỗi độ dài cố định. Với SHA-256, output là 256 bit. Hash tốt có tính deterministic, avalanche (đổi một ký tự làm output đổi lớn), khó đảo ngược và khó tìm collision thực tế.

```text
"Loan-001"      -> 29f...a1
"loan-001"      -> c82...91   // khác một ký tự, hash khác hoàn toàn
```

Hash **không phải mã hóa**: encryption có key để decrypt; hash không có API hợp lệ để lấy input trở lại.

## Vì sao cần

Ví dụ đời sống:

1. Niêm phong phong bì: nếu bị mở/đổi nội dung, seal không còn khớp.
2. Chữ ký điện tử thường ký hash của tài liệu lớn thay vì ký từng byte trực tiếp.

Ví dụ backend:

1. `package-lock.json`/checksum phát hiện package download bị đổi.
2. Password hashing dùng salt + algorithm chuyên dụng (Argon2/bcrypt), không dùng SHA-256 đơn thuần.

## Node.js example

```ts
import { createHash } from 'node:crypto';

function sha256(value: string): string {
  return createHash('sha256').update(value, 'utf8').digest('hex');
}

console.log(sha256('hello'));
console.log(sha256('Hello')); // output khác hoàn toàn
```

## Canonical JSON: chi tiết dễ làm hỏng proof

Hai JSON nhìn giống nhau có thể khác bytes do key order, whitespace hoặc timezone. Luôn canonicalize trước khi hash.

```ts
const proofPayload = {
  amountVnd: '100000000', // string: tránh floating point
  loanId: 'loan_01H...',
  schemaVersion: 1,
  status: 'APPROVED',
};
const canonical = JSON.stringify(proofPayload); // production: stable key ordering
const proofHash = sha256(canonical);
```

```text
PostgreSQL record -> normalize fields -> stable JSON -> SHA-256 -> Fabric state
```

## P2P Lending examples

1. `LoanApprovedProof`: hash loan terms, risk-score version và approver reference.
2. `RepaymentProof`: hash repayment id, amount, bank reference, received timestamp.

Không hash low-entropy secret như OTP/CCCD một mình: attacker có thể thử toàn bộ khả năng. Với dữ liệu nhạy cảm cần HMAC/key management hoặc không đưa lên chain.

## Fabric context

Fabric tự hash transaction/block. Chaincode của bạn vẫn có thể lưu business proof hash để đối soát external data. Hai việc này khác nhau: Fabric block hash bảo vệ ledger; business hash liên kết ledger với record off-chain.

## FAQ và sai lầm

**Hash giống nhau có nghĩa data chắc chắn giống?** Trong thực tế SHA-256 collision rất khó, nhưng vẫn phải canonicalize đúng.

**Hash che dữ liệu chứ?** Không chắc. Email, CCCD hay amount có domain nhỏ có thể bị đoán.

**Dùng `JSON.stringify` là đủ?** Chỉ khi mọi bên quy ước cùng thứ tự/key format. Hãy version schema và test vector.

## Best practice

- Lưu `schemaVersion`, algorithm và canonicalization version cùng proof.
- Dùng integer minor unit/string cho tiền; không hash number floating point.
- Viết test: input known phải tạo expected hash known.

## Tổng kết

Hash là dấu vân tay dùng để phát hiện thay đổi, không phải kho chứa dữ liệu. Xem [Transaction](03-Transaction.md) để biết hash proof được ghi như thế nào.
