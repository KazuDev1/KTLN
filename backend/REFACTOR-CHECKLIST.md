# Checklist tách service backend

- [x] **Khoản vay · lập hồ sơ** — Tách kiểm tra điều kiện, tính lịch dự kiến và tạo hồ sơ để thay đổi sản phẩm vay không ảnh hưởng luồng duyệt.
- [x] **Khoản vay · AI** — Tách chấm điểm, xử lý thử lại và tạo gợi ý để phân biệt lỗi nhà cung cấp với quyết định duyệt.
- [x] **Khoản vay · thẩm định** — Tách truy vấn chi tiết, quyết định và phê duyệt theo chính sách để kiểm tra quy tắc duyệt riêng.
- [x] **Khoản vay · Fineract** — Tách khởi tạo khoản vay, điều kiện giải ngân và thực thi giải ngân để dễ kiểm tra thứ tự giao dịch.
- [x] **Khoản vay · trả nợ** — Tách trả nợ, đối soát, tất toán và tra cứu lịch trả để dễ kiểm tra giao dịch lặp và hoàn tiền.
- [x] **Hợp đồng** — Tách tài liệu, nghiệp vụ ký của người vay và nhà đầu tư, đồng bộ SmartCA để kiểm tra riêng từng bước ký.
- [x] **Xác thực** — Tách đăng ký, mật khẩu, OTP, PIN và sinh trắc học để giảm phụ thuộc vào quản lý phiên. Giữ nguyên OTP thử nghiệm.
- [x] **Cấu hình AI** — Tách chuẩn hóa cài đặt, thống kê sử dụng và kiểm tra kết nối để thay đổi cấu hình không ảnh hưởng số liệu.
- [x] **Công cụ AI** — Tách truy vấn, đề xuất và xác nhận để kiểm tra riêng quyền đọc và thao tác ghi.
- [x] **Báo cáo vận hành** — Tách số liệu tổng quan, biểu đồ và hàng đợi để dễ đối chiếu nguồn dữ liệu.
- [x] **Kiểm tra sau khi tách** — Kiểm tra kiểu, build NestJS và chạy toàn bộ Jest với MongoDB tạm để phát hiện thay đổi API hoặc hành vi.


## P0 — Kiểm soát thay đổi và gỡ phụ thuộc ngược

- [x] **Đo lỗi toàn backend** — Đã chạy `npm run lint:check` trên `src` gồm cả kiểm thử để chọn thứ tự sửa. Lần đầu có 11.407 lỗi và 786 cảnh báo trên 587 file. Ba nhóm nhiều lỗi nhất là khoản vay (4.909), đầu tư (1.846) và thanh toán (917). Trong đó toàn dự án có 5.579 lỗi định dạng và 3.178 lỗi truy cập thuộc tính thiếu kiểu.
- [x] **Kiểm thử trước khi đổi kiến trúc** — Bổ sung các tình huống còn thiếu cho yêu cầu lặp, thiếu quyền, nhà cung cấp hết thời gian chờ và lỗi ghi dữ liệu sau khi chuyển tiền. Kiểm tra số lần gọi nhà cung cấp, trạng thái lưu và kết quả trả về để phát hiện giao dịch trùng.
- [x] **Thử chuyển phần đối soát sang NestJS** — Đăng ký `LoanRepaymentReconciliationService` trong `loan.module.ts`, truyền qua constructor và bỏ getter tạo mới. Dùng kiểm thử khởi tạo module để phát hiện thiếu provider và kiểm tra lại cách phân bổ gốc, lãi.
- [x] **Gỡ phụ thuộc ngược khi giải ngân** — Thay các kiểu `LoanService['...']` và callback `.bind(this)` trong `LoanDisbursementService` bằng dịch vụ kiểm tra điều kiện, khởi tạo khoản vay và ghi sự kiện. Xác nhận các dịch vụ này không phụ thuộc ngược vào `LoanService` để tránh vòng phụ thuộc.
- [ ] **Chuyển từng nhóm còn lại sang NestJS** — Làm lần lượt với khoản vay, hợp đồng, xác thực, AI và báo cáo. Bỏ getter tạo service thủ công khi NestJS đã quản lý phụ thuộc. Kiểm tra trạng thái dùng chung của SmartCA và Gemini, tránh dùng lẫn dữ liệu giữa hai yêu cầu. Giữ nguyên OTP thử nghiệm.
- [ ] **Sửa lỗi ESLint theo module** — Ưu tiên truy cập dữ liệu chưa rõ kiểu, gán sai kiểu và tác vụ bất đồng bộ chưa xử lý lỗi. Chạy lại ESLint sau từng nhóm để xác nhận hết lỗi trong phạm vi sửa, không tắt quy tắc để đạt kết quả. Đã kiểm tra 10 file khoản vay với 0 lỗi và 0 cảnh báo. Toàn bộ src còn 10.942 lỗi, 628 cảnh báo và 404 file chưa đúng định dạng.

## P1 — Làm rõ nghiệp vụ và dữ liệu

- [x] **Định kiểu dữ liệu Fineract** — Thay `any` trong `loan-default-debt.ts`, giải ngân và trả nợ bằng kiểu phản hồi cụ thể. Kiểm tra dữ liệu ngay khi nhận để phân biệt số tiền bằng 0 với trường bị thiếu. Thêm test cho cả hai trường hợp.
- [x] **Tách các bước trả nợ** — Giữ `repayFineractLoan` điều phối việc xác thực, ghi nhận yêu cầu, gọi nhà cung cấp, đối soát và bù trừ. Tách từng bước để dễ xác định lỗi xảy ra trước hay sau khi tiền đã chuyển. Chạy lại các tình huống P0 sau mỗi bước.
- [ ] **Gom truy vấn dùng chung** — Đối chiếu các truy vấn tìm khoản vay, hợp đồng và giao dịch. Chỉ đưa truy vấn có cùng quy tắc vào repository để tránh sao chép bộ lọc. Kiểm tra quyền sở hữu, trạng thái và phiên giao dịch được giữ nguyên.
- [ ] **Kiểm thử qua API công khai** — Thay truy cập hàm private, `Object.create(Service.prototype)` và ép kiểu `as any` trong các bài kiểm thử bằng cách gọi dịch vụ phụ trách nghiệp vụ với phụ thuộc giả lập. Giữ các kiểm tra số tiền, quyền và số lần gọi để việc đổi tên hàm nội bộ không làm hỏng test.

## P2 — Duy trì chất lượng trên CI

- [ ] **Chuẩn hóa log và lỗi** — Thống nhất mã lỗi, mã theo dõi yêu cầu và cách ghi lỗi nhà cung cấp để truy vết được giao dịch. Kiểm tra log không chứa OTP, token, khóa API hoặc số giấy tờ đầy đủ.
- [x] **Siết TypeScript từng bước** — Chạy thử `strictBindCallApply` và `noImplicitAny` riêng từng tùy chọn, sửa lỗi phát sinh rồi mới bật trong `tsconfig.json`. Kiểm tra cả source và test để phát hiện callback sai tham số.
- [x] **Tách lệnh kiểm tra khỏi lệnh sửa** — Thêm `lint:check` và `format:check` trong `package.json` để kiểm tra ESLint và Prettier mà không ghi file. Xác nhận chạy hai lệnh không làm thay đổi mã nguồn.
- [ ] **Cập nhật CI backend** — Thêm kiểm tra kiểu, ESLint và định dạng vào `.github/workflows/backend.yml`, giữ Jest và build hiện có. Xác nhận CI bắt được lỗi và toàn bộ kiểm thử chạy thành công với MongoDB tạm trước khi kết thúc. Đã kiểm tra cục bộ với 10 file trọng tâm, kể cả mẫu sai qua stdin. Còn mở rộng phạm vi và xác nhận trên GitHub Actions.
