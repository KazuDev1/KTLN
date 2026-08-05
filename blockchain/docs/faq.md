# FAQ tổng hợp

## Có cần blockchain cho mọi loan không?

Không. Chỉ anchor milestone/proof có giá trị đối soát giữa các bên. Core loan workflow, PII, UI và reporting vẫn nằm PostgreSQL. Xem [24](24-P2P-Lending-Architecture.md).

## Fabric có làm eKYC an toàn hơn không?

Fabric không thay OCR, liveness, consent hoặc access control. Nó chỉ có thể neo hash/reference của một kết quả eKYC đã được xử lý hợp lệ. Không ghi ảnh/CCCD raw lên ledger.

## Vì sao backend, không phải mobile, gọi Fabric?

Gateway cần certificate/private signing key. Đưa key vào mobile làm mất kiểm soát identity, certificate rotation và policy. Mobile gọi NestJS với JWT; backend authorize rồi gọi Fabric. Xem [23](23-NestJS-Integration.md).

## Hash của CCCD có an toàn không?

Không tự động. CCCD có format/domain đoán được; hash đơn không phải anonymization. Không đưa CCCD/hash thô lên ledger. Xem [02](02-Hash.md).

## Khi Fabric down thì loan có được approve không?

Đây là business policy. Có thể fail closed, hoặc persist `PENDING_BLOCKCHAIN` qua outbox và chỉ hoàn tất exposure bên ngoài sau commit. Không có distributed transaction giữa DB và Fabric. Xem [23](23-NestJS-Integration.md).

## Transaction id có phải proof business id không?

Không. Transaction ID định danh transaction Fabric; `loanId`, `repaymentId`, source version và payload hash là business proof identity. Lưu mapping rõ ràng.

## Có thể sửa dữ liệu đã ghi Fabric không?

Không sửa history như SQL. Tạo correction/reversal transaction mới, và thiết kế privacy ngay từ đầu để không cần “xóa” PII trên ledger.

## Chaincode có gọi API ngân hàng/Fineract không?

Không. Nó phải deterministic. Backend nhận/xác minh bank/Fineract response off-chain rồi ghi hash proof. Xem [16](16-Chaincode.md).

## Bắt đầu code từ đâu?

Đọc [22](22-CRUD-Example.md), chạy local network theo [18](18-Fabric-Network.md)/[19](19-Docker-Deployment.md), rồi tạo Fabric adapter theo [23](23-NestJS-Integration.md). Không tích hợp mobile trước.
