# Nghiệm thu Dashboard Admin — 12/10/2026

Branch `dev`. Không đổi backend, công thức tài chính, database, seed; không commit/push/revert.

## Giao diện và dữ liệu

- Dark Theme hiện có. Nhãn 14px, giá trị 24–30px, trạng thái tối thiểu 12px; card responsive 1/2/4 cột.
- Hai nhóm KPI độc lập: dòng tiền trong kỳ (giải ngân gộp, thu nợ, phí nền tảng, lãi đã trả nhà đầu tư) và trạng thái hiện tại (dư nợ gốc, khoản gọi vốn, khoản quá hạn, hồ sơ cần xử lý).
- Bộ lọc thời gian, loading skeleton, empty state và lỗi tổng quan/công việc độc lập có thử lại.
- Hai biểu đồ dùng API thật: dòng tiền và trạng thái khoản vay. Dòng tiền giải ngân là người vay thực nhận; chi trả nhà đầu tư là tổng chi trả, không phải tiền lãi.
- Mỗi KPI mở được báo cáo và drawer truy nguồn. Nguồn, công thức, thời gian truy vấn/sự kiện/đồng bộ, khử trùng lặp, hoàn/đảo giao dịch và cảnh báo vẫn được giữ. Các chỉ tiêu/biểu đồ phụ và nhật ký giữ trong drawer đối soát.
- Không chuyển null/unavailable thành zero. Dư nợ thiếu bằng chứng đồng bộ Fineract hiển thị Chưa xác minh, kể cả API trả 0 từ tập khoản vay local rỗng. Giá trị nguồn không bị sửa và vẫn xem được trong drawer.

## API hiện có

- GET `/api/v1/staff/analytics/overview?from=...&to=...&bucket=...`
- GET `/api/v1/staff/analytics/queue?page=...&limit=10&issueKind=...`
- Drilldown `/reports?kind=...&from=...&to=...&bucket=...` dùng GET `/api/v1/staff/analytics/reports/:kind`.
- KPI hiện tại mở danh sách khoản vay theo bộ lọc hiện có.

## File sửa/thêm

Sửa:

- `admin-portal/src/app/(protected)/dashboard/page.tsx`
- `admin-portal/src/features/analytics/dashboard-overview.tsx`
- `admin-portal/src/features/analytics/analytics-api.ts` — bổ sung type bằng chứng đã có trong response.
- `admin-portal/src/features/analytics/analytics-chart.tsx`
- `admin-portal/src/features/analytics/period-filter.tsx`
- `admin-portal/src/features/analytics/priority-queue.tsx`
- `admin-portal/scripts/analytics.test.mjs`

Thêm:

- `admin-portal/src/features/analytics/dashboard-model.ts`
- `admin-portal/src/features/analytics/kpi-card.tsx`
- `admin-portal/src/features/analytics/data-status.tsx`
- `admin-portal/src/features/analytics/metric-audit.tsx`

Sửa lỗi biên dịch xuất hiện trong lúc kiểm tra: đưa `use client` lên trước import ở `admin-portal/src/features/loans/components/loan-review-detail.tsx` và `admin-portal/src/features/users/components/ekyc-review-detail.tsx`. Giữ nội dung nghiệp vụ của các màn hình này.

## Kết quả kiểm tra

- TypeScript `--noEmit`: PASS.
- ESLint toàn portal và các file Dashboard: PASS.
- `test:analytics`: 7/7 PASS. Kiểm tra null/zero/stale, bằng chứng dư nợ, phân biệt kỳ/snapshot, giữ khoảng ngày khi drilldown, không coercion giá trị thiếu trên chart, tiền chính xác vượt Number safe integer.
- `test:workspace`: 5/5 PASS.
- `architecture:check`: PASS.
- `test:admin-remediation`: 18/20 PASS, 2 FAIL ở `scripts/business-format.test.mjs`. Kỳ vọng cũ: dữ liệu thiếu là `—`, ngày là `7/10/26`; formatter dùng chung hiện trả `Chưa có dữ liệu`, `07/10/2026`. Formatter được thay đổi ngoài phần redesign; không sửa suite này.
- UI dữ liệu thật: desktop 1440×1000, tablet 768×1024, mobile 390×844 và 320×780. `scrollWidth` bằng viewport width tại các kích thước đã kiểm tra; không tràn ngang.
- Mở/đóng drawer KPI; đổi kỳ 30→7→30 ngày; KPI hiện tại độc lập với kỳ; report thu nợ mở đúng loại/kỳ và tải dữ liệu thật.
- Kiểm tra empty state công việc bằng response thật. Error state tổng quan/queue đã triển khai; chưa chủ động ngắt backend để thử lỗi mạng. Không dùng fixture hay số liệu minh họa.

Ảnh nghiệm thu: `desktop.jpg`, `mobile.jpg`, `charts.jpg` trong thư mục này.
