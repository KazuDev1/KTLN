# Bổ sung — Loan Documents và Risk Evidence (Future Design)

## Current Implementation Status

**STATUS: DEFERRED / FUTURE ENHANCEMENT**

Tài liệu này chỉ ghi nhận thiết kế tương lai cho hồ sơ/chứng từ gắn với từng mục đích vay. Chức năng Loan Documents / Loan Evidence hiện **chưa được triển khai**.

Trong phạm vi task này:

- Không thay đổi Mobile, Backend, Admin Portal hoặc Fineract.
- Không thay đổi Mongo schema, DTO, controller, API hay loan lifecycle hiện tại.
- Không thêm dependency, migration, seed data hoặc cơ chế upload.
- Không triển khai document verification, AI scoring mới hay quyết định tự động.

Đây là architectural/design reference cho phase sau.

## 1. Phạm vi và ranh giới domain

**Loan Documents / Loan Evidence** là các tài liệu và bằng chứng hỗ trợ cho **một Loan Application cụ thể**, thường gắn với Loan Product và purpose mà Borrower đã chọn.

Loan Documents phải được phân biệt với các nguồn dữ liệu dùng chung của người dùng:

| Nhóm dữ liệu | Ví dụ | Phạm vi sử dụng |
|---|---|---|
| User Profile | Họ tên, CCCD, ngày sinh, địa chỉ, nghề nghiệp, nguồn thu nhập, thu nhập tháng | Hồ sơ người dùng; có thể được dùng làm input được phép cho nhiều nghiệp vụ |
| eKYC | Ảnh giấy tờ, kết quả OCR, liveness, trạng thái xác minh | Xác minh danh tính |
| Financial Profile | Thu nhập, dòng tiền, nghĩa vụ tài chính, thông tin tài khoản nhận tiền | Đánh giá năng lực tài chính |
| Credit Score | Điểm tín dụng nội bộ, credit summary, kết quả AI risk | Eligibility và risk assessment |
| Loan Documents / Evidence | Giấy báo nhập học, hóa đơn, báo giá, hợp đồng thi công | Bằng chứng cho mục đích vay của Loan Application |

Thông tin trong bốn nhóm đầu không tự động trở thành Loan Document chỉ vì được sử dụng trong quá trình xét duyệt. Nếu một tài liệu được tái sử dụng cho nhiều hồ sơ, việc tham chiếu và quyền sử dụng phải được xác định riêng ở phase triển khai.

## 2. Product-specific document requirements

Mỗi Loan Product có thể khai báo một bộ yêu cầu tài liệu khác nhau. Requirement phải là cấu hình theo sản phẩm, không hardcode theo tên sản phẩm trong Mobile hoặc service hiện tại.

Ví dụ định hướng:

- **Vay học phí:** giấy báo nhập học, thông báo học phí, hóa đơn/chứng từ học phí.
- **Vay y tế:** phiếu viện phí, hóa đơn, chỉ định điều trị.
- **Vay mua thiết bị:** báo giá, hóa đơn, chứng từ mua hàng.
- **Vay sửa nhà:** báo giá sửa chữa, hợp đồng thi công.
- **Vay tiêu dùng:** có thể không yêu cầu tài liệu.

Các ví dụ trên chỉ minh họa cho thiết kế, không phải business rule đang hoạt động.

Requirement nên chứa mô tả hiển thị, loại tài liệu, hướng dẫn, điều kiện áp dụng và mức độ yêu cầu. Cấu hình tài liệu của sản phẩm phải được version hóa hoặc có cách xác định phiên bản hiệu lực.

## 3. Flexible evidence model

Loan Documents chủ yếu là **Risk Evidence**, không phải một eligibility gate áp dụng cho mọi sản phẩm.

Mỗi requirement tương lai có một trong ba mức:

| Level | Ý nghĩa nghiệp vụ |
|---|---|
| `REQUIRED` | Chỉ dùng khi quy định pháp lý hoặc business rule thực sự bắt buộc. Chỉ level này mới có thể block submit, và chỉ khi policy của sản phẩm đã xác định rõ. |
| `RECOMMENDED` | Khuyến nghị để tăng độ tin cậy của hồ sơ. Thiếu tài liệu không ngăn Borrower submit Loan Application, nhưng có thể làm evidence confidence thấp hơn hoặc risk assessment cao hơn. |
| `OPTIONAL` | Hoàn toàn tự nguyện, dùng để bổ sung thông tin hoặc tăng confidence. |

Ví dụ, Borrower chọn sản phẩm vay học phí nhưng chưa nhập học hoặc đang chuẩn bị nhập học nên chưa có giấy báo nhập học và thông báo học phí. Hệ thống không được mặc định từ chối hồ sơ chỉ vì thiếu các tài liệu `RECOMMENDED`. Borrower vẫn có thể:

```text
Submit
  → AI Risk Assessment
  → Staff/Admin Review
  → Approved / Rejected
  → Funding
  → Investor Decision
```

Thiếu evidence có thể ảnh hưởng đến completeness, confidence hoặc risk recommendation; nó không đồng nghĩa với automatic rejection. Chỉ requirement `REQUIRED` có policy rõ ràng mới có thể tạo điều kiện chặn.

## 4. Vị trí trong loan lifecycle hiện tại

Thiết kế tương lai dự kiến chèn một bước hồ sơ động sau khi Borrower chọn Product và trước khi xác nhận Submit:

```text
Eligibility
  → Loan Product
  → Loan Request Draft / Input
  → (Future) Loan Document / Evidence Collection
  → Repayment Preview
  → Submit Loan Request
  → AI Risk Assessment
  → Funding / Review / Approval theo policy đã chốt
  → Contract
  → Fineract Loan
  → Disbursement
  → Active Loan
```

Vị trí chính xác của Review, Funding và Contract hiện vẫn chịu ảnh hưởng bởi `DECISION-001` trong tài liệu lifecycle. Loan Documents không tự giải quyết open question đó.

Quan hệ với các phase hiện có:

- **Loan Product:** là nguồn requirement theo product và policy version.
- **Loan Request Draft:** có thể chứa dữ liệu tạm thời và trạng thái collection, nhưng không được coi là hồ sơ immutable trước Submit.
- **Repayment Preview:** vẫn chỉ là preview; việc thu thập tài liệu không biến preview thành official schedule.
- **Submit Loan Request:** snapshot requirement và các evidence reference cần được chụp cùng application nếu feature được triển khai.
- **AI Credit Scoring:** có thể nhận evidence features/metadata được phép, không được tự quyết định cuối cùng.
- **Loan Review and Approval:** Staff/Admin review evidence và quyết định cuối cùng với đầy đủ audit trail.
- **Fineract Loan / Disbursement:** chỉ chịu trách nhiệm core lending và giao dịch tài chính; không phải nơi lưu binary documents.

Nếu thiết kế này có xung đột với một lifecycle decision hiện tại, phải ghi nhận thành TODO/FUTURE CONSIDERATION và chốt ở decision record tương ứng; không tự ý sửa flow hiện hành.

## 5. Future AI and verification direction

Đây chỉ là hướng thiết kế, chưa triển khai:

```text
Loan Documents
  ↓
Document Verification
  ↓
Evidence Completeness
  ↓
Evidence Confidence
  ↓
AI Credit / Risk Assessment
  ↓
Staff Review
```

Các chỉ số có thể xem xét ở phase sau:

- document completeness;
- số lượng hoặc loại `RECOMMENDED` còn thiếu;
- evidence quality;
- verification status và verification method;
- evidence confidence;
- risk contribution hoặc explanation reference.

AI chỉ cung cấp evidence/risk recommendation. AI không phải final decision maker; quyết định `APPROVED` hoặc `REJECTED` vẫn thuộc Staff/Admin có thẩm quyền và phải có lý do, phiên bản evidence, thời điểm và audit record.

## 6. Privacy và investor visibility

Raw sensitive documents của Borrower không được mặc định expose cho Investor. Đặc biệt không expose trực tiếp:

- ảnh CCCD hoặc tài liệu có PII;
- hồ sơ y tế;
- tài liệu chứa địa chỉ, số định danh hoặc thông tin tài chính nhạy cảm;
- binary file hoặc object-storage URL không được kiểm soát quyền.

Investor trong các phase sau chỉ nên nhận derived information ở mức phù hợp với policy, ví dụ:

- `Evidence Level: Strong / Medium / Weak`;
- `Documents verified: 2/3`;
- `Risk Level: Medium`;
- `Verified Evidence` badge;
- các summary/explanation đã được redaction.

Staff/Admin có quyền review raw documents khi cần và chỉ trong phạm vi authorization. Mọi lần xem, tải xuống, verify hoặc thay đổi trạng thái tài liệu cần có audit event khi feature được triển khai.

## 7. Data ownership và source of truth

| Dữ liệu | Hệ thống dự kiến sở hữu |
|---|---|
| Loan Application và lifecycle state | MongoDB / P2P backend |
| Document requirement snapshot | MongoDB / P2P backend |
| Document metadata, evidence status, verification result | MongoDB / P2P backend |
| Risk-related metadata và derived evidence summary | MongoDB / P2P backend; AI là nơi tính kết quả |
| Binary file, image, PDF, supporting document | Object Storage / MinIO |
| Loan Account, principal, interest, charges, schedule, balance, disbursement và repayment transactions | Fineract |

Fineract không phải primary storage cho Loan Documents. Binary document không được lưu trực tiếp trong Mongo Loan document và không được đẩy vào Fineract chỉ để thay thế object storage.

MongoDB chỉ lưu metadata/reference, ví dụ object key đã được kiểm soát. Object storage phải có access control, retention và lifecycle policy phù hợp. Fineract tiếp tục là source of truth cho core lending, official schedule và mọi giao dịch tài chính.

## 8. Conceptual data model (concept only)

Các type dưới đây chỉ minh họa, **không phải schema/DTO hiện tại**:

```text
LoanProductDocumentRequirement
  type
  displayName
  level: REQUIRED | RECOMMENDED | OPTIONAL
  description
  acceptedMimeTypes[]
  maxSize
  policyVersion

LoanDocument
  id
  loanId
  requirementType
  storageObjectKey
  fileName
  mimeType
  fileSize
  checksum
  status
  uploadedAt
  verificationStatus
  verifiedAt
  verifiedBy
  rejectionReason

LoanApplication
  ...existing application snapshot...
  documentRequirementSnapshot[]
  documentReferences[]
  evidenceSummary
```

`documentRequirementSnapshot[]` phải được chụp tại thời điểm Borrower submit. Nếu cấu hình Product thay đổi sau đó, Loan Application cũ vẫn giữ đúng requirement và policy version đã áp dụng lúc submit. Snapshot không được cho phép client tự sửa các trường policy, level, verification result hoặc risk metadata.

## 9. Future UX behavior

Màn hình hồ sơ vay phải dynamic theo Loan Product:

```text
Chọn sản phẩm vay
  → Đăng ký vay vốn
  → Hồ sơ vay vốn (dynamic documents)
  → Dự toán khoản vay
  → Xác nhận / Submit
```

- Nếu `documentRequirements = []`, có thể bỏ qua màn hình hồ sơ.
- Nếu chỉ có `OPTIONAL` hoặc `RECOMMENDED`, hiển thị `Bổ sung hồ sơ` và `Bỏ qua / Tiếp tục`.
- Nếu có `REQUIRED`, chỉ block khi policy của sản phẩm xác nhận tài liệu đó thực sự bắt buộc.
- UI không hardcode loại tài liệu theo product code.
- Upload progress, retry, file validation, offline behavior và error copy sẽ được thiết kế ở phase implementation riêng.

Các label và trạng thái tương lai phải đi qua i18n hiện hành; không đưa raw sensitive content vào notification hoặc investor-facing UI.

## 10. Security, retention và audit considerations

Các quyết định cần chốt trước khi triển khai:

- ai được upload, xem, verify, reject và xóa tài liệu;
- object key có thể truy cập một lần hay signed URL có thời hạn;
- encryption at rest/in transit;
- virus/malware scanning và MIME sniffing;
- checksum và immutable versioning;
- retention/deletion theo loại tài liệu và nghĩa vụ pháp lý;
- redaction trước khi tạo investor summary;
- audit event cho upload, access, verification, rejection và deletion;
- xử lý tài liệu của application bị cancel/reject/repay.

Không dùng URL object storage hoặc tên file làm authorization. Mọi quyền truy cập phải được kiểm tra theo `userId`, `loanId`, role và policy server-side.

## 11. Future acceptance criteria

Khi phase implementation được mở, tối thiểu cần xác nhận:

1. Requirement được lấy theo Loan Product và snapshot tại submit.
2. Thiếu `RECOMMENDED`/`OPTIONAL` không tự động block submit.
3. Chỉ `REQUIRED` có policy hợp lệ mới có thể block.
4. Retry upload/verification không tạo duplicate metadata hoặc duplicate financial side effect.
5. Raw document chỉ Staff/Admin được cấp quyền mới xem được; Investor chỉ nhận derived summary.
6. AI không thể tự chuyển application thành `APPROVED`.
7. Fineract vẫn là nguồn chính thức cho Loan Account, schedule, disbursement và repayment.
8. Document metadata, verification và audit history có thể đối soát với object storage.
9. Requirement cũ không thay đổi khi Product configuration được cập nhật về sau.
10. Mobile và Admin Portal không tự hardcode business policy hoặc risk decision.

## 12. TODO / Future considerations

- Chốt `DECISION-001` về thứ tự Funding, Review/Approval và Contract.
- Chốt Product configuration ownership/versioning giữa MongoDB và Fineract.
- Xác định loại evidence nào được đưa vào AI features và cách giải thích kết quả.
- Định nghĩa verification provider, manual review queue và SLA.
- Chốt retention, legal hold, deletion và data-subject request.
- Xác định investor disclosure policy và các mức summary được phép hiển thị.
- Thiết kế outbox/event contract cho upload, verification và evidence changes.
- Bổ sung acceptance/test scenarios vào lifecycle khi feature được phê duyệt triển khai.

## 13. References

Tài liệu này bổ sung cho các phase hiện có, đặc biệt:

- [04 — Loan Products](04-phase-02-loan-products.md)
- [05 — Loan Request Draft and Input](05-phase-03-loan-request-draft-and-input.md)
- [06 — Repayment Preview](06-phase-04-repayment-preview.md)
- [07 — Submit Loan Request](07-phase-05-submit-loan-request.md)
- [08 — AI Credit Scoring](08-phase-06-ai-credit-scoring.md)
- [10 — Loan Review and Approval](10-phase-08-loan-review-and-approval.md)
- [11 — Contract Readiness](11-phase-09-contract-readiness.md)
- [12 — Fineract Loan Provisioning](12-phase-10-fineract-loan-provisioning.md)
- [13 — Disbursement](13-phase-11-disbursement.md)
- [16 — Data Ownership and Source of Truth](16-data-ownership-and-source-of-truth.md)
- [19 — Security and Authorization Requirements](19-security-and-authorization-requirements.md)

Không file lifecycle hiện hữu nào bị đổi numbering hoặc rewrite trong task này.
