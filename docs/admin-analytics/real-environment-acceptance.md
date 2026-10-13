# Nghiệm thu môi trường Admin thật — 11/10/2026

## 1. Staff login: BLOCKED

Admin production server đã khởi động bằng `npm run start` trên port 3001. Browser thực tế truy cập `/dashboard`, hiển thị kiểm tra phiên rồi chuyển đến `/auth/login`. Console quan sát trên trang đăng nhập không có error/warn. Bằng chứng: `acceptance-login.png`.

Chưa thực hiện đăng nhập thành công, chưa gọi API dưới phiên staff thật. Không nhập mật khẩu đoán, đọc/khôi phục passwordHash, tạo JWT, sửa tài khoản hoặc bật fixture authentication. STAFF_ADMIN_EMAIL và STAFF_ADMIN_PASSWORD không được cấu hình; các biến này không phải điều kiện bắt buộc để người dùng tự đăng nhập qua UI bằng tài khoản hiện có.

Backend port 3000 chưa chạy. Không chạy entrypoint thông thường: AutoInvestWorkerService và FundingLifecycleService bắt đầu xử lý ngay trong onModuleInit; CreditScoringRecoveryService và LoanServicingSyncService cũng có lifecycle worker. Mongoose AppModule bật autoIndex ngoài production, ObjectStorageService có lifecycle khởi tạo. Chưa có cơ chế acceptance tắt toàn bộ tác động này được kiểm chứng. Vì yêu cầu giữ money flow và không migrate, không sửa worker hoặc giả lập provider để vượt blocker.

## 2. Fineract connectivity: FAIL

Endpoint local cấu hình: `http://127.0.0.1:8082/fineract-provider/api/v1`. Kiểm tra TCP thực tế trả ECONNREFUSED. Container `fineract-dev-fineract-1` exited 255 từ 2026-10-07T01:56:50Z; port host 8082 ánh xạ container 8080. MariaDB liên quan cũng exited 255 cùng thời điểm. Bằng chứng hiện tại xác định service dừng; chưa có bằng chứng endpoint sai. Chưa kiểm chứng HTTP authentication, tenant, balances hoặc transaction history vì kết nối TCP thất bại. Không khởi động Docker/Fineract/MariaDB, không thay đổi cấu hình hoặc volume.

## 3. Kết quả UI

| Màn hình / chức năng | Kết quả thực tế |
| --- | --- |
| Login, Dashboard chưa có phiên | PASS giới hạn: chuyển về login; chưa chứng minh server authorization |
| Dashboard KPI/charts; 7/30/90/custom; Action Queue; card drill-down | BLOCKED: chưa có backend an toàn và phiên staff thật |
| Loan Applications / Payments filters | BLOCKED cùng nguyên nhân |
| Reports và tải CSV/XLSX qua browser | BLOCKED; kiểm chứng service export local không thay thế UI download |
| Jobs Monitoring / Policy History | BLOCKED UI; nguồn local đọc được, job history chưa có quan sát |
| Loan Detail / repayment schedule | BLOCKED UI và đối chiếu schedule LIVE |
| Loading/empty/error/unavailable sau đăng nhập | BLOCKED |
| Desktop/tablet responsive Dashboard | BLOCKED; không suy ra từ trang login |
| Console/network màn hình được bảo vệ | Chưa quan sát được; console login không có error/warn |

## 4. Financial reconciliation: LOCAL / LIVE UNAVAILABLE

Chạy lại `verify-admin-analytics.ts` với MongoDB thật, không boot AppModule. Artifact `acceptance-local-verification.json`: REAL_MONGO_READ_PASS, 10 phép đối chiếu độc lập khớp; số bản ghi và SHA-256 tài liệu của tám collections kiểm tra giữ nguyên trước/sau. Đây là kiểm chứng LOCAL, không phải API HTTP có staff auth hoặc LIVE Fineract.

| Metric | Giá trị VND / trạng thái |
| --- | --- |
| Gross disbursement | UNAVAILABLE; không dùng fee ledger làm authoritative |
| Net borrower disbursement | 168.080.000 LOCAL |
| Borrower repayment / principal | 174.000.000 / 170.000.000 LOCAL |
| Investor payout / principal | 174.000.000 / 170.000.000 LOCAL |
| Early settlement collected / investor compensation | 4.000.000 / 4.000.000 LOCAL |
| Explicit borrower/investor interest | 0 / 0 LOCAL |
| Origination platform fee | 1.920.000 LOCAL; không phải tổng doanh thu platform |
| Outstanding principal | 0 theo tập loan local hiện tại; LIVE UNAVAILABLE |
| Reversal/refund authoritative provider history | UNAVAILABLE |

Tám loại report có số dòng service/export nhất quán. Chưa kiểm chứng CSV/XLSX download, nội dung file qua UI và RBAC bằng phiên thực. Chênh 4 triệu tiếp tục được giải thích bằng trường phí tất toán sớm và bù đắp nhà đầu tư; không tự phân loại thành interest/revenue.

Read model cần lưu bằng chứng thực từ Fineract: provider loan/transaction ID, tenant/source, loại disbursement/repayment/reversal, tiền tệ và amount breakdown, ngày nghiệp vụ/ngày quan sát, tham chiếu giao dịch bị đảo, snapshot outstanding/schedule và per-loan last successful sync, reconciliation status. Chỉ triển khai sau khi lấy và đối chiếu được response thực; lượt này không tạo lịch sử hay snapshot giả.

## 5. Lỗi mới và targeted fixes

Không xác minh được lỗi Analytics mới cần sửa. Blocker môi trường là Fineract/MariaDB dừng và entrypoint backend có worker side effect. Không sửa business flow để phục vụ nghiệm thu. Chỉ thêm báo cáo, ảnh và artifact đọc dữ liệu.

## 6. Tests / build

Backend TypeScript và build PASS. Jest Analytics: 16 PASS, 32 SKIPPED (suite Mongo opt-in); không gọi skipped là PASS. Admin TypeScript và production build PASS; Analytics 3/3 PASS; financial boundary check PASS. Không chạy fixture server, seed hoặc integration suite có ghi test database trong lượt này.

## 7. Việc còn cần thực hiện

1. Người vận hành xác minh volume/backup và trạng thái MariaDB/Fineract trước khi khôi phục service hiện có; không reset/seed. Sau đó kiểm tra lại endpoint/auth/tenant bằng request đọc.
2. Cần bootstrap acceptance được kiểm chứng không chạy worker, không auto-create/index và không gọi endpoint có tác động tài chính; entrypoint hiện tại chưa đáp ứng. Không chạy `npm run start:dev` backend để nghiệm thu dưới yêu cầu không side effect.
3. Khi backend an toàn đã sẵn sàng, người dùng tự đăng nhập tại `http://localhost:3001/auth/login` bằng tài khoản staff hiện có. Không gửi mật khẩu trong chat. Sau đó mới nghiệm thu toàn bộ màn hình và authorization thật.

## 8. Git / database safety

Branch giữ `dev`. Không commit/push/reset/revert, không sửa .env, passwordHash, worker, money flow, SmartCA, Smart OTP, allocator hoặc investment flow. Không thao tác project P2P nhóm trước. Không reset/seed/drop/migrate database. Script đọc xác minh counts và document digests không đổi. Các 39 tracked modified files từ trước vẫn được giữ; không áp dụng source-code patch trong lượt này. Build chỉ sinh artifact build local. Admin server thử nghiệm được dừng sau kiểm tra.
