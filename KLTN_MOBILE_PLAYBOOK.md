# Playbook rà soát và tối ưu PERA Mobile

Dùng tài liệu này để tiếp nhận mã nguồn, rà soát theo từng chặng và kiểm tra hồi quy cho ứng dụng Người vay và Nhà đầu tư của đồ án KLTN. Quy trình bốn chặng kế thừa kinh nghiệm từ HDCap. Các đường dẫn và lệnh bên dưới áp dụng cho PERA trên nhánh `dev` tại commit `25396769`.

## Prompt mở đầu cho Codex

> Bạn là Senior Mobile Engineer phụ trách PERA Mobile (Expo, React Native, TypeScript). Đọc playbook này, kiểm tra nhánh và thay đổi sẵn có, sau đó rà soát chỉ đọc Chặng 0 và Chặng 1. Báo cáo theo mức Cao / Trung bình / Thấp. Với mỗi phát hiện, ghi đường dẫn và dòng, điều kiện phát sinh, tác động, đề xuất nhỏ nhất và cách xác minh. Phân biệt phát hiện từ source, kết quả test và hành vi quan sát trên thiết bị. Chờ tôi chọn các mục cần sửa trước khi thay đổi mã nguồn. Giữ nguyên luồng nghiệp vụ và chỉ stage, commit hoặc push khi được yêu cầu.

## Bản đồ dự án

Mobile dùng Expo SDK 57, Expo Router, React Native 0.86.3 và TypeScript. Mobile gọi API NestJS. Backend điều phối MongoDB, MinIO, Apache Fineract và Fabric REST Gateway khi luồng nghiệp vụ yêu cầu. Dùng Admin Portal để kiểm tra thao tác của nhân viên như duyệt eKYC hoặc duyệt hồ sơ vay trong buổi demo.

| Khi cần kiểm tra | Điểm bắt đầu |
| --- | --- |
| Điều hướng, truy cập theo phiên và theo vai trò | [Route Expo Router](mobile/src/app), gồm `(auth)`, `(ekyc)` và `(app)` |
| Cấu hình API, request có xác thực và lưu token | [Authenticated request](mobile/src/services/api/authenticated-request.ts), [SecureStore](mobile/src/services/storage/secure-token-storage.ts) |
| Đăng nhập và Smart OTP | [Feature auth](mobile/src/features/auth), [lưu Smart OTP](mobile/src/features/auth/services/smart-otp-storage.ts) |
| CCCD, selfie, trạng thái duyệt | [Feature eKYC](mobile/src/features/ekyc), [route eKYC](mobile/src/app/(ekyc)) |
| Hồ sơ vay, ví, hợp đồng, thông báo | [Route ứng dụng](mobile/src/app/(app)), [feature finance](mobile/src/features/finance) |
| Đầu tư, hợp đồng đầu tư | [Feature investor](mobile/src/features/investor), [route đầu tư](mobile/src/app/(app)/investments) |
| Theme, font, cache truy vấn | [Theme](mobile/src/theme), [query client](mobile/src/services/query/query-client.ts) |
| Cấu hình native, EAS và kiểm thử | [Expo config](mobile/app.json), [EAS](mobile/eas.json), [package scripts](mobile/package.json) |

## Chạy môi trường local

1. Từ thư mục gốc `KLTN`, kiểm tra nhánh và worktree bằng `git status --short --branch`. Giữ các thay đổi đã có.
2. Chạy backend theo cấu hình local. Kiểm tra địa chỉ và cổng mà thiết bị có thể truy cập. NestJS gắn tiền tố route `/api`. [Bootstrap của backend](backend/src/main.ts)
3. Vào `mobile`, chạy `npm ci` nếu chưa cài dependency. Nếu chưa có `.env`, tạo từ `.env.example` và đặt `EXPO_PUBLIC_API_BASE_URL` theo địa chỉ backend. Với điện thoại thật, dùng IP LAN của máy chạy backend và kết nối cùng mạng. Với Android Emulator, dùng `http://10.0.2.2:3000` nếu backend chạy trên máy host tại cổng 3000.
4. Chạy `npm start` để mở Expo Go. Nếu cần kiểm tra thay đổi native trên Android, dùng `npm run android` với Android SDK và thiết bị hoặc emulator đã sẵn sàng.
5. Mở ứng dụng, xác nhận tải được màn đăng nhập rồi dùng tài khoản demo để xác nhận một request có xác thực trả dữ liệu của đúng tài khoản.

Xem hướng dẫn cài đặt và kết nối chi tiết trong [README Mobile](mobile/README.md). Biến `EXPO_PUBLIC_*` đi vào bundle ứng dụng. Giữ token Gateway và thông tin truy cập dịch vụ phía backend.

## Quy trình bốn chặng

### Chặng 0 — Dọn mã không còn sử dụng

- Rà các màn, hook, helper, asset và dependency nghi trùng. Kiểm tra route theo tên file, export gián tiếp, import động, config plugin, asset reference và peer dependency trước khi kết luận có thể bỏ.
- Rà `console.*` quanh đăng nhập, eKYC, giao dịch và hợp đồng. Ghi nhận metadata chẩn đoán cần thiết, loại thông tin nhận dạng, token, OTP và nội dung tài liệu khỏi log.
- Xác nhận cả hai vai trò và các route liên quan sau khi bỏ một màn hoặc component. Giữ các trạng thái giao diện đang dùng chung giữa nhiều màn.

#### Kết quả dọn mã Chặng 0

| Đợt | Phạm vi đã dọn | Số dòng xóa |
| --- | --- | ---: |
| 1 | Script reset và thành phần mẫu Expo, tab bar cũ, chỉ báo bước đầu tư tự động và style không còn nơi gọi | 1.417 |
| 2 | Bốn ảnh mẫu Expo, khai báo CSS trùng với Expo, các màn và component cũ không còn nơi gọi | 889 |
| 3 | UI xác thực cũ, component theme và placeholder, kiểu dữ liệu tài chính cũ và style của chỉ báo bước đã bỏ | 686 |

Ba đợt giảm tổng cộng 2.992 dòng trong `mobile/`. Sau đợt 3, `git diff --check` sạch. TypeScript còn một lỗi tại màn lịch trả nợ. Lint báo 18 lỗi và 33 cảnh báo. Bộ test đạt 56/57, với test thuật ngữ trên màn lịch trả nợ còn lỗi từ trước. Chưa kiểm tra ứng dụng trên thiết bị.

Phần dọn mã và asset đã hoàn tất. Mục rà log vẫn đang mở.

### Chặng 1 — Bảo vệ phiên, dữ liệu và giao dịch

- Đối chiếu cấu hình Expo, plugin Android, cấu hình EAS và build thực tế khi rà HTTP. Profile `production` đọc API URL từ môi trường EAS, yêu cầu HTTPS và tắt Android cleartext. [EAS](mobile/eas.json), [cấu hình Expo](mobile/app.config.js)
- Lần theo nguồn URL ở `Linking.openURL` và WebView, nhất là hợp đồng và callback. Xác thực scheme, host và đường dẫn theo từng luồng. Rà quyền truy cập file của WebView theo nhu cầu thực tế.
- Kiểm tra vòng đời token, Smart OTP, cache truy vấn và file tải về khi hết phiên, đăng xuất hoặc đổi tài khoản. Dùng cơ chế SecureStore hiện có cho dữ liệu bí mật cần lưu trên thiết bị.
- Giữ luồng eKYC theo thứ tự mặt trước CCCD → mặt sau CCCD → selfie. Kiểm tra quyền camera, chụp lại, khôi phục sau gián đoạn và trạng thái sau khi gửi hồ sơ.
- Với đầu tư, thanh toán và thao tác hợp đồng, kiểm tra bước xác thực, khóa gửi lặp và trạng thái khi request timeout. Đối chiếu trạng thái nghiệp vụ từ backend trước khi hiển thị kết quả cuối.
- Khi rà dependency, dùng `npm audit --omit=dev --audit-level=high`. Đối chiếu gói trực tiếp và lockfile trước khi đề xuất bản vá tương thích với Expo. Tránh tự động nâng dependency bằng `npm audit fix --force`.

#### Kiểm tra triển khai Chặng 1

Đã kiểm tra cấu hình production từ chối HTTP, manifest Android tắt cleartext, bundle Android xuất thành công và trình xem render hai trang PDF trên Chromium. Backend auth đạt 28/28 test. Mobile đạt 57/58 test, với lỗi thuật ngữ màn lịch trả nợ còn từ Chặng 0. Audit còn 3 mục High trong chuỗi Expo Router và 5 mục Moderate.

- Triển khai backend và mobile cùng đợt để màn Smart OTP gửi mật khẩu hiện tại theo hợp đồng API mới. Kiểm tra kích hoạt mới, khôi phục secret và trường hợp mật khẩu sai.
- Đăng ký lại sinh trắc học sau khi chuyển sang kho khóa có xác thực hệ điều hành. Kiểm tra cả thao tác hủy prompt và đăng nhập thành công.
- Đặt API HTTPS thật trong môi trường EAS `production`. Nếu SmartCA hoặc kho tài liệu dùng origin riêng, cấu hình biến tương ứng theo [README Mobile](mobile/README.md#7-environment-configuration).
- Kiểm tra ứng dụng trên thiết bị với hai tài khoản demo. Bao gồm đổi tài khoản khi request còn chạy, yêu cầu lại mã đặt mật khẩu, chụp CCCD và selfie rồi đăng xuất, xem PDF nhiều trang và hoàn tất luồng ký SmartCA. Xác minh chứng thư ký của AAB production trước khi phát hành.

### Chặng 2 — Đo và cải thiện hiệu năng

- Ghi số liệu trước khi sửa. Đo từ lúc mở ứng dụng đến khi thao tác được, thời gian tải nội dung màn hình, số request khi quay lại tab và số request khi ứng dụng xuống nền. Dùng cùng thiết bị, bộ dữ liệu và điều kiện mạng để so sánh.
- Kiểm tra việc tải font tại [root layout](mobile/src/app/_layout.tsx) và [cấu hình font](mobile/src/theme/fonts.ts). Nếu font tùy chọn làm chậm khởi động, tải theo nhu cầu và kiểm tra lần mở lại với font đã lưu.
- Chạy song song các request độc lập khi giữ được xử lý lỗi theo từng phần. Khi chỉnh refetch, kiểm tra query key, hủy request và cơ chế invalidation. Giữ dữ liệu cũ trong lúc làm mới khi giao diện hỗ trợ.
- Với polling, kiểm tra cleanup khi đổi màn hoặc xuống nền và cách đồng bộ khi quay lại. Kiểm tra quy tắc cập nhật riêng của trạng thái giao dịch trước khi chỉnh tần suất.

#### Kết quả tối ưu Chặng 2

- Khi khởi động, PERA nạp bốn file của họ font mặc định hoặc họ font đã lưu. Nếu chọn font hệ thống, ứng dụng bỏ qua bước nạp font tùy chỉnh. Bộ chọn nạp một độ đậm cho mỗi mẫu khi mở. Cả 40 file font vẫn nằm trong bundle để có thể chọn trên thiết bị.
- Lần focus đầu của dashboard tải tóm tắt tín dụng và hạn mức Người vay một lần mỗi mục. Dashboard Nhà đầu tư tải danh sách tài khoản ngân hàng một lần. Các lần quay lại tab vẫn làm mới dữ liệu này.
- Polling trạng thái SmartCA của hai luồng ký và kiểm tra bản cập nhật OTA dừng khi app xuống nền. Sau khi quay lại foreground, các luồng đang theo dõi kiểm tra một lần rồi tiếp tục theo chu kỳ.
- Chi tiết khoản vay tải lịch trả nợ và điều kiện cơ cấu song song sau khi biết trạng thái khoản vay. Bỏ khoảng chờ cố định 350–400 ms khi kéo làm mới ở Chi tiết khoản vay, Lịch sử thanh toán, Lịch trả nợ và Tất toán.
- Các bộ đếm Smart OTP và báo giá tất toán dùng thời gian hiện tại khi ứng dụng quay lại foreground. Hộp nạp tiền đầu tư tự động đọc secret một lần khi mở để hiển thị mã và vẫn đọc lại khi xác nhận giao dịch.
- Bộ test vòng đời kiểm tra số lần gọi, tập font được nạp và chuyển trạng thái foreground/background. Thời gian khởi động thực tế cần đo trên thiết bị.

### Chặng 3 — Giảm trùng lặp và chia màn hình lớn

- So sánh đầu vào, định dạng tiền, cách làm tròn, giá trị rỗng và xử lý lỗi trước khi gom helper.
- Với màn lớn, ưu tiên tách style, hàm thuần và các phần trình bày nhận props. Giữ thứ tự xác thực và gửi giao dịch, điều kiện chặn gửi lặp và cách khôi phục lỗi.
- Tìm tham chiếu theo tên export và đường dẫn trước khi di chuyển. Dùng `rg` nếu có, hoặc `Get-ChildItem` kết hợp `Select-String` trong PowerShell.

#### Kết quả tái cấu trúc Chặng 3

- Tách cụm tất toán thành màn lập đề nghị, màn danh sách và chi tiết của Nhà đầu tư, cùng các màn quyết định của Người vay. Dùng chung hàng thông tin, nhãn trạng thái và style giữa các màn.
- Tách Hồ sơ và nhóm Bảo mật khỏi `account-screens.tsx`. Các màn dùng `GradientHeader` import trực tiếp từ component điều hướng. Công tắc ngôn ngữ và giao diện dùng cùng phần trình bày và giữ biểu tượng, hoạt ảnh riêng theo từng lựa chọn.
- Dùng chung formatter ngày giờ ở luồng ký của Người vay và Nhà đầu tư. Giữ kết quả chuỗi rỗng khi ngày giờ thiếu hoặc không hợp lệ.

## Kiểm tra thay đổi

Chạy lệnh từ `KLTN/mobile`. Bộ kiểm thử dùng Node Test Runner và `--experimental-strip-types`. Node 22 là lựa chọn cho các lệnh bên dưới.

```powershell
npx tsc --noEmit
npm run lint
npm test
```

Khi cần chạy suite theo luồng, dùng `npm run test:transaction-auth`, `npm run test:early-settlement`, `npm run test:investor-settlement` hoặc `npm run test:investor-exit`. Với file test mới, kiểm tra `git check-ignore -- <duong-dan>`. Exit code `1` cho biết đường dẫn không bị ignore.

| Phạm vi thay đổi | Kiểm tra trên ứng dụng |
| --- | --- |
| Xác thực hoặc cache | Đăng nhập, hết phiên, đăng xuất rồi đổi tài khoản. Kiểm tra route và dữ liệu hiển thị của phiên mới. |
| eKYC | Chụp mặt trước, mặt sau, selfie, chụp lại và gửi hồ sơ. Đối chiếu trạng thái sau xử lý với Admin Portal. |
| Người vay | Tạo hoặc mở hồ sơ demo, xem hợp đồng, kiểm tra lịch trả nợ hoặc tất toán theo phạm vi sửa. |
| Nhà đầu tư | Mở khoản đầu tư, kiểm tra xác thực giao dịch và trạng thái sau phản hồi thành công, lỗi hoặc timeout. |
| Font, điều hướng hoặc tải dữ liệu | Mở lại app, đổi tab, chuyển nền rồi quay lại. Đối chiếu trạng thái tải và số request. |

Ghi kết quả từng lệnh, phiên bản build hoặc thiết bị đã dùng và các lỗi nền nếu có. Với lỗi kết nối, kiểm tra địa chỉ API trên thiết bị và phản hồi backend trước khi quy nguyên nhân cho form đăng nhập. Với thay đổi hiệu năng, báo số đo trước và sau trên cùng điều kiện.

## Ràng buộc nghiệp vụ và dữ liệu demo

- Nguồn chính sách điểm tín dụng là [credit-score.policy.ts](backend/src/modules/credit-score/policies/credit-score.policy.ts). Dải điểm hợp lệ là `403–706`. Nhóm **Xuất sắc** từ `645–706` có hạn mức tối đa `200.000.000 ₫`. Giữ cách hiển thị khi backend trả về xếp hạng hoặc hạn mức rỗng.
- Trên Fabric, chỉ ghi các mã tham chiếu đã băm, mã băm chứng từ và dữ liệu nghiệp vụ tối thiểu theo thiết kế. Giữ tên thật, số điện thoại và CCCD ngoài ledger.
- Kiểm tra lịch sử Fabric theo mã định danh nghiệp vụ và thời điểm chạy demo. Theo quy ước dự án, giữ nguyên ledger và Docker volumes. Chỉ chạy reset hoặc seed dữ liệu khi phạm vi thao tác đã được người dùng duyệt.
- Các số liệu seed, trạng thái triển khai chaincode và kết quả đối soát trong ngữ cảnh bàn giao là mốc tham chiếu. Kiểm tra trực tiếp môi trường demo trước khi dùng các số đó trong buổi bảo vệ.
