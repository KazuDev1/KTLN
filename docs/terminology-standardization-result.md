# KLTN TERMINOLOGY STANDARDIZATION RESULT

## 1. CURRENT TERMINOLOGY AUDIT

Baseline: e1d00ca trên dev. Đã tìm các thuật ngữ yêu cầu trong backend schema/DTO/service, provider mappings, mobile/admin types và labels, contract template, tests/docs. Inventory gồm 4385 dòng baseline có match; phân loại A/B/C/D/F tại [terminology-audit.json](terminology-audit.json). Inventory tự động là chỉ mục rà soát, không phải chứng minh toàn bộ business logic.

A: technical names đúng, bao gồm Fineract penalty bucket, creditScorePenalty, default configuration và Investor domain. B: alias legacy giữ tương thích. C: UI gọi lãi quá hạn là phí phạt. D: điều khoản overdue/early settlement chưa tách nghĩa rõ. E: hai vấn đề thực tế mô tả tại mục 14. F: test/docs wording, bao gồm tài liệu financial audit lịch sử giữ nguyên làm evidence; glossary hiện hành đã cập nhật.

## 2. STANDARD TERMINOLOGY

| Old | New | Scope |
|---|---|---|
| Phí phạt / Penalty dùng chung cho overdue | Lãi và nghĩa vụ quá hạn; chưa phân loại nếu thiếu bằng chứng | Borrower/admin/API |
| Phí phạt trên gốc | Lãi trên dư nợ gốc quá hạn | Borrower/contract |
| Phí chậm trả trên lãi | Lãi chậm trả trên tiền lãi | Borrower/contract |
| overdueInterest trong payoff | unpaidDueInterest (giữ alias cũ) | API |
| penaltyAmount / lateFees | Legacy aggregate + semantic components/status | API/history |
| Phí tất toán sớm | Phí trả nợ trước hạn / Early Settlement Fee | Borrower/admin/contract |
| Kỳ hạn cho tổng số tháng vay | Thời hạn cho vay / loan term | Borrower/admin/DTO |
| Kỳ hạn trả nợ | Installment / Repayment Schedule | Schedule |
| Reschedule | Điều chỉnh kỳ hạn trả nợ; maturity không đổi | Glossary/contract |
| Loan Extension | Gia hạn nợ; maturity mới lớn hơn ban đầu | Glossary/contract |
| DEFAULTED / Nợ xấu | Nợ xấu theo chính sách hệ thống / Internal Default | Borrower/admin/contract |

Mapping đầy đủ và quy tắc API tại [terminology-standard.md](terminology-standard.md).

## 3. BACKEND

Thêm borrower-obligation-semantics và payment-obligation-semantics. Official schedule expose obligation tại loan và installment; default snapshot expose obligation với null cho subset gốc quá hạn chưa được lưu. Payoff expose normalInterest, unpaidDueInterest, hai loại lãi quá hạn, violationPenalty, unclassifiedOverdueCharges và status phân loại. Payment history/oversight expose chargeBreakdown, normalInterest và earlySettlementFee.

DTO/OpenAPI mô tả rõ term/maturity so với installment, và amount basis. Legacy fields retained/deprecated về nghĩa: penaltyAmount, penaltyDue/Paid/Remaining, totalPenalties, remainingPenalties, penaltyOutstanding, accumulatedPenaltyUntilDefault, penaltyEnabled, penaltyBase, stopPenaltyAtDefault, penaltyStartAfterDays, lateFees, penaltyFee, overdueInterest. Fineract field names/status/types giữ nguyên. Không đổi schema/index/decorator persistence hoặc công thức thu tiền.

## 4. MOBILE

Cập nhật borrower loan detail, repayment schedule, make payment, payoff, form đăng ký vay và contract summary. Hai thành phần lãi có dòng riêng từ backend; lịch sử không đủ thông tin có dòng chưa phân loại. Các số cũ từ overdueBreakdown được ghi rõ lũy kế; breakdown nghĩa vụ dùng basis OUTSTANDING. Các phí khoản vay khác được hiển thị riêng nếu có. Term/repayment period và Internal Default được phân biệt. Frontend không tự suy đoán phân bổ charges.

## 5. ADMIN

Chính sách nghĩa vụ quá hạn thay cho quá hạn/phí phạt; ô lãi chậm trả hiển thị/nhập phần trăm (10), chuyển về cùng hệ số API (0.1); tách nhãn rate trên gốc, late interest on interest, grace và default nội bộ. Tier chỉ phân loại rủi ro, không tăng rate/fee. Payment oversight hiển thị semantic components hoặc khoản chưa phân loại; early settlement fee riêng. Cập nhật loan review/status/customer labels ở vi/en. Hiện admin không có màn overdue ledger độc lập; không tạo workflow mới chỉ để đổi terminology.

## 6. CONTRACT

Renderer dùng chung Application Contract và Final Agreement cập nhật điều 3.4/3.6, thêm 3.7/3.8: tách hai loại lãi, phí trả nợ trước hạn, phạt vi phạm khác cần thỏa thuận riêng, reschedule khác extension và default nội bộ. Không có điều khoản gọi chung overdue là phí phạt khi trả chậm. PDF extraction tests đã kiểm tra cả hai loại hợp đồng. PDF/hashes đã ký và dữ liệu contract lịch sử không được regenerate/migrate. Vấn đề rate snapshot vẫn cần follow-up tại mục 14.

## 7. OVERDUE

Before: các field local đã tính hai thành phần nhưng UI gọi tổng là phí phạt; số accrued dễ bị hiểu là remaining.

After: semantic outstanding components tách overduePrincipal, unpaidDueInterest, overduePrincipalInterest, lateInterestOnUnpaidInterest, violationPenalty, unclassifiedOverdueCharges và totalOverdueObligation. normalInterest chứa unpaidDueInterest nên không cộng hai lần. Khi aggregate khác accrued components sau partial repayment hoặc đến từ provider/historical chưa phân loại, components là null; giữ nguyên tổng chưa phân loại. Payment history dùng basis TRANSACTION. Không cộng accrued breakdown lần nữa vào nghĩa vụ outstanding.

## 8. EARLY SETTLEMENT

Chuẩn tên Phí trả nợ trước hạn. Giữ nguyên policy/rate/base, fee amount, investor/platform allocation, expiry, token và idempotency. Due unpaid normal interest vẫn khác accrued not-due interest. lateFees/penaltyFee legacy không được tự gọi là phạt vi phạm. Kiểm thử fee/overdue charges không double-count và backward aliases giữ nguyên.

## 9. RESCHEDULE / EXTENSION

Reschedule: dời kỳ trả nợ nhưng maturity không đổi. Loan Extension: maturity mới sau maturity cũ. Funding deadline extension chỉ kéo dài gọi vốn. Glossary, hợp đồng và admin funding note nêu rõ ba khái niệm. Không triển khai reschedule/loan-extension workflow mới.

## 10. DEFAULT

DEFAULTED từ 91 ngày là default configuration/policy nội bộ, không mô tả là rule pháp luật bắt buộc. Threshold/state transition, grace handling và stop-interest switches giữ nguyên; labels nói rõ Internal Default. Không đổi enums hoặc tình trạng dữ liệu cũ.

## 11. INVESTOR SIDE

Giữ Investment, Funding, Investor Acceptance, Repayment Allocation, Early Exit, Transfer và Auto Invest. Không chỉnh monetary allocation/transfer/exit/auto-invest services. Các test investor backend và mobile/admin investor-exit cùng chạy regression. Shared loan-status labels chỉ mô tả default policy của khoản vay.

## 12. BACKWARD COMPATIBILITY

Không destructive migration/reset hoặc đổi Mongo field/index. Tests đọc Decimal128 và Extended JSON lịch sử, không mutate input. Những trường cũ vẫn tồn tại; client types mới dùng optional semantic fields để đọc server cũ. Khoản thiếu bằng chứng không được đoán split hoặc coi null là 0. API snapshot lịch sử chưa ghi subset gốc quá hạn có totalOverdueObligation null. Chiến lược future backfill: dùng transaction/charge identities và immutable ledger allocations; giữ aggregate/provenance, reconcile tổng, để ambiguous records unclassified. Không backfill tỷ lệ hoặc đổi toàn bộ penalty thành một loại lãi.

## 13. TESTS

Backend: focused 8 suites, 229/229 PASS trước khi thêm test tier invariance. Full regression 728/730 PASS, 77/79 suites PASS; includes new tier-invariance test. Hai fail có sẵn: eKYC liveness fixture gửi thiếu 3 ảnh; staff-financial DTO test mong accountNo không mask và thiếu phoneNumber. Bốn source/test files đó không có diff với baseline. Evidence: ../terminology-backend-regression.json.

Mobile: 17/17 PASS, gồm terminology, early settlement và investor exit. Admin: 10/10 PASS, cùng phạm vi tương ứng. TypeScript backend/mobile/admin PASS. Không chạy manual flow tạo khoản vay hoặc sửa dữ liệu test sạch.

Reproduce:
- backend: npx tsc --noEmit; npx jest --runInBand
- mobile/admin-portal: npx tsc --noEmit; npm run test:terminology
- mobile/admin-portal: node --experimental-strip-types --test scripts/terminology.test.mjs scripts/early-settlement.test.mjs scripts/investor-exit.test.mjs

## 14. BUSINESS LOGIC ISSUES FOUND

LOGIC ISSUE FOUND — contract overdue rate/policy snapshot mismatch. Điều 3.4 hiện cố định 150% lãi suất trong hạn, còn calculator nhận overduePrincipalRateMultiplier cấu hình. Ví dụ lãi trong hạn 12%, multiplier 1.2: runtime 14.4%/năm, template vẫn mô tả 18%/năm. ContractTerms chưa có accepted overdue policy snapshot với rate/base/late-interest rate; câu mô tả late interest cũng chưa ràng buộc một rate snapshot. Cần thiết kế chấp thuận/snapshot và versioning điều khoản; task này giữ nguyên số tiền/rule, không tự thay đổi rate của khoản vay đang có.

LOGIC ISSUE FOUND — LOAN_PRINCIPAL_OUTSTANDING có thể dùng gốc chưa đến hạn. overdue-calculator lấy toàn bộ input.loanPrincipalOutstanding trong chế độ này thay cho principalRemaining của kỳ quá hạn. Ví dụ chỉ 1M gốc quá hạn nhưng 10M toàn khoản vay còn nợ, base tính lãi thành 10M. Đây khác khái niệm overduePrincipal trong mapping. Cần chốt phạm vi/thỏa thuận và xử lý khoản vay đã snapshot trước khi sửa công thức. Không tự sửa lớn vì làm đổi accrual hiện tại.

Việc không phân loại được historical/partial-payment charges là giới hạn dữ liệu, không được trình bày thành một lỗi tính tiền đã được chứng minh.

## 15. FILES CHANGED

- admin-portal/package.json
- admin-portal/scripts/terminology.test.mjs
- admin-portal/src/features/oversight/components/payments-page.tsx
- admin-portal/src/features/oversight/types.ts
- admin-portal/src/features/settings/sections/early-settlement-section.tsx
- admin-portal/src/features/settings/sections/overdue-section.tsx
- admin-portal/src/i18n/messages/en/customer-directory.json
- admin-portal/src/i18n/messages/en/loan-review.json
- admin-portal/src/i18n/messages/en/oversight.json
- admin-portal/src/i18n/messages/en/settings.json
- admin-portal/src/i18n/messages/en/status.json
- admin-portal/src/i18n/messages/vi/customer-directory.json
- admin-portal/src/i18n/messages/vi/loan-review.json
- admin-portal/src/i18n/messages/vi/oversight.json
- admin-portal/src/i18n/messages/vi/settings.json
- admin-portal/src/i18n/messages/vi/status.json
- backend/src/modules/contract/loan-application-contract-pdf.spec.ts
- backend/src/modules/contract/loan-application-contract-pdf.ts
- backend/src/modules/loan/borrower-obligation-semantics.spec.ts
- backend/src/modules/loan/borrower-obligation-semantics.ts
- backend/src/modules/loan/dto/borrower-obligation.dto.ts
- backend/src/modules/loan/dto/create-loan.dto.ts
- backend/src/modules/loan/dto/repayment-preview.dto.ts
- backend/src/modules/loan/loan.controller.ts
- backend/src/modules/loan/loan.service.spec.ts
- backend/src/modules/loan/loan.service.ts
- backend/src/modules/loan/overdue-calculator.spec.ts
- backend/src/modules/payment/borrower-payoff.controller.ts
- backend/src/modules/payment/payment-obligation-semantics.spec.ts
- backend/src/modules/payment/payment-obligation-semantics.ts
- backend/src/modules/payment/payment.service.ts
- backend/src/modules/payment/schemas/payment.schema.ts
- backend/src/modules/system-settings/overdue-policy.types.ts
- docs/loan-lifecycle/01-domain-and-terminology.md
- docs/terminology-audit.json
- docs/terminology-standard.md
- docs/terminology-standardization-result.md
- mobile/package.json
- mobile/scripts/early-settlement.test.mjs
- mobile/scripts/terminology.test.mjs
- mobile/src/features/finance/api/finance.api.ts
- mobile/src/features/finance/components/borrower-loan-detail-screen.tsx
- mobile/src/features/finance/components/contract-screen.tsx
- mobile/src/features/finance/components/loan-apply-screen.tsx
- mobile/src/features/finance/components/make-payment-screen.tsx
- mobile/src/features/finance/components/my-loans-screen.tsx
- mobile/src/features/finance/components/payoff-screen.tsx
- mobile/src/features/finance/components/repayment-schedule-screen.tsx
- mobile/src/features/finance/utils/early-settlement-display.ts
- mobile/src/features/finance/utils/overdue.ts
- mobile/src/i18n/locales/en.json
- mobile/src/i18n/locales/vi.json
- terminology-backend-regression.json

Các reset/verify reports đã có trước task này vẫn được giữ tại local. Không commit/push các thay đổi của task terminology.

## 16. FINAL STATUS

NEEDS FOLLOW-UP.

Terminology/UI/API compatibility và contract wording đã chuẩn hóa trong phạm vi an toàn. Hai vấn đề policy/contract/base cần quyết định nghiệp vụ và thay đổi có versioning; full regression còn hai fail baseline ngoài phạm vi. Không mất historical data, không rename persisted fields, không đổi cash-flow logic.
