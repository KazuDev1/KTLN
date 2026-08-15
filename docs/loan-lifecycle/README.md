# Tài liệu Vòng đời Khoản vay (Loan Lifecycle)

## Mục tiêu
Tài liệu này cung cấp các yêu cầu nghiệp vụ (Requirement Specification) cho quá trình tạo yêu cầu vay và vòng đời khoản vay (Loan Lifecycle). Tài liệu tập trung vào phân tích nghiệp vụ, không bao gồm code hay mô tả chi tiết cách triển khai kỹ thuật (implementation).

## Phạm vi (Scope)
Phạm vi tài liệu bao gồm toàn bộ luồng nghiệp vụ của người vay (Borrower), bắt đầu từ bước kiểm tra điều kiện đủ để vay (Eligibility) cho đến khi khoản vay chuyển sang trạng thái đang hoạt động (Active Loan). Nhà đầu tư (Investor) chỉ được nhắc đến trong giai đoạn gọi vốn (Funding). 

Các phần không nằm trong phạm vi tài liệu này (Out of scope): Thiết kế giao diện người dùng (UI design), thuật toán ghép cặp đầu tư (matching), hệ thống sổ cái (ledger), mã nguồn và quá trình chuyển đổi dữ liệu (migration).

## Luồng nghiệp vụ chính
Borrower -> Kiểm tra điều kiện (Eligibility) -> Chọn sản phẩm vay (Loan Product) -> Nhập thông tin -> Xem trước lịch trả nợ (Preview, không persist Loan) -> Nộp hồ sơ (Submit, tạo DRAFT rồi chuyển theo lifecycle hiện tại) -> Chấm điểm bằng AI (AI Scoring) -> Gọi vốn (Funding) -> Thẩm định và Phê duyệt (Review/Approval) -> Hợp đồng (Contract) -> Tạo tài khoản trên Fineract -> Giải ngân (Disbursement) -> Khoản vay hoạt động (Active Loan).

## Yêu cầu từ tài liệu gốc và các điểm cần làm rõ
Theo yêu cầu từ tài liệu gốc, hệ thống cần hỗ trợ định danh điện tử (eKYC), chấm điểm rủi ro bằng AI, thẩm định hồ sơ, gọi vốn từ nhiều nhà đầu tư (Investor), quản lý hợp đồng, giải ngân và trả nợ qua Fineract, cùng với việc lưu dấu vết kiểm toán (audit) bằng Blockchain.

Đang có một sự thiếu thống nhất về thứ tự các bước: Báo cáo hiện tại ưu tiên luồng AI -> Phê duyệt (Approval) -> Gọi vốn (Funding) -> Giải ngân (Disbursement). Tuy nhiên, một số mô tả lại đặt bước ký hợp đồng và phê duyệt sau khi đã gọi vốn thành công. Vấn đề này được ghi nhận tại `DECISION-001` và trạng thái hiện tại là **Chưa chốt**.

Ở phiên bản hiện tại, Mobile xem trước lịch trả nợ stateless từ input; khi Borrower xác nhận Submit, Backend mới tạo Loan `DRAFT` rồi chuyển theo lifecycle hiện hành. Hệ thống vẫn hỗ trợ gọi vốn cơ bản cho các khoản vay ở trạng thái `APPROVED` hoặc `FUNDING`, xem trước lịch trả nợ canonical từ Fineract và yêu cầu trả nợ. Dịch vụ AI hiện tại chỉ thực hiện đọc hồ sơ điểm tín dụng. Fineract chưa được tích hợp để tự động tạo Loan Account.

## Thứ tự triển khai dự kiến
1. Kiểm tra điều kiện vay, danh mục sản phẩm, lưu nháp hồ sơ và xem trước lịch trả nợ.
2. Nộp hồ sơ (đảm bảo tính idempotent) và lưu dữ liệu được ghi nhận tại thời điểm đó (immutable snapshot).
3. Tích hợp AI, mô hình đọc dữ liệu (read model) và hệ thống thông báo.
4. Xử lý luồng Phê duyệt - Gọi vốn - Đặt chỗ khoản đầu tư (reservation).
5. Quản lý hợp đồng, tích hợp Fineract và thực hiện giải ngân.
6. Quản lý khoản vay đang hoạt động, xử lý nợ quá hạn và lưu dấu vết kiểm toán.

## Chỉ mục tài liệu
- [00 - Tổng quan](00-overview.md)
- [01 - Thuật ngữ và Khái niệm Domain](01-domain-and-terminology.md)
- [02 - State Machine của Khoản vay](02-loan-state-machine.md)
- [27 - Blockchain integration boundary](27-blockchain-integration.md)
- [03 - Giai đoạn 1: Kiểm tra điều kiện vay](03-phase-01-loan-eligibility.md)
- [04 - Giai đoạn 2: Sản phẩm vay](04-phase-02-loan-products.md)
- [05 - Giai đoạn 3: Tạo bản nháp và Nhập thông tin](05-phase-03-loan-request-draft-and-input.md)
- [06 - Giai đoạn 4: Xem trước lịch trả nợ](06-phase-04-repayment-preview.md)
- [07 - Giai đoạn 5: Nộp hồ sơ vay](07-phase-05-submit-loan-request.md)
- [08 - Giai đoạn 6: Chấm điểm tín dụng bằng AI](08-phase-06-ai-credit-scoring.md)
- [09 - Giai đoạn 7: Gọi vốn và Ghép cặp](09-phase-07-funding-and-matching.md)
- [10 - Giai đoạn 8: Thẩm định và Phê duyệt](10-phase-08-loan-review-and-approval.md)
- [11 - Giai đoạn 9: Chuẩn bị Hợp đồng](11-phase-09-contract-readiness.md)
- [12 - Giai đoạn 10: Khởi tạo khoản vay trên Fineract](12-phase-10-fineract-loan-provisioning.md)
- [13 - Giai đoạn 11: Giải ngân](13-phase-11-disbursement.md)
- [14 - Giai đoạn 12: Khoản vay hoạt động và Theo dõi trả nợ](14-phase-12-active-loan-and-repayment-read-model.md)
- [15 - Các trường hợp lỗi và Cơ chế khôi phục](15-error-and-recovery-scenarios.md)
- [16 - Quyền sở hữu dữ liệu và Nguồn dữ liệu chính thức](16-data-ownership-and-source-of-truth.md)
- [17 - Yêu cầu giao tiếp giữa Backend và Mobile](17-backend-mobile-contract-requirements.md)
- [18 - Hệ thống Thông báo và Sự kiện kiểm toán](18-notifications-and-audit-events.md)
- [19 - Yêu cầu về Bảo mật và Phân quyền](19-security-and-authorization-requirements.md)
- [20 - Điều kiện nghiệm thu và Kịch bản kiểm thử](20-acceptance-criteria-and-test-scenarios.md)
- [21 - Các vấn đề cần quyết định](21-open-questions-and-business-decisions.md)
