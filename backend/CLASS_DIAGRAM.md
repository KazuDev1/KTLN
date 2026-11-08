# Class diagram backend KLTN

Tài liệu này mô tả các lớp nghiệp vụ, lớp điều phối và mô hình dữ liệu của backend trong source hiện tại. Các đường nối giữa document Mongo được đánh dấu là **tham chiếu logic**: ứng dụng lưu ID trong document, không dùng khóa ngoại kiểu SQL.

## Phạm vi

- Bao gồm NestJS tại `backend/src`, các schema Mongo được module đăng ký, eKYC tại `ekyc_service`, hai service scorecard tại `credit_scoring_api` và `fineract/fineract-s-dev`, cùng Fabric chaincode/gateway trong `blockchain`.
- Bao gồm danh mục controller, service và worker đang được đăng ký trong `AppModule`.
- DTO, test fixture, lớp của thư viện/framework và từng hàm tiện ích không được bung thành node riêng. Các DTO chỉ mô tả request/response và không tạo quan hệ miền dữ liệu.
- `fineract/fineract-dev` là bản Apache Fineract upstream có hơn 5.500 file Java. Sơ đồ thể hiện nó qua interface tích hợp của KLTN, không chép toàn bộ lớp upstream vào sơ đồ.
- Các lớp dưới đây phản ánh source đã kiểm tra; sơ đồ không chứng minh trạng thái triển khai/runtime của từng service.

## Bản đồ module NestJS

Mỗi hàng liệt kê toàn bộ controller và service/worker thuộc module đang được `AppModule` nạp. Module `users` chỉ đăng ký schema `User`; nhiều module khác truy cập schema này.

| Module | Controller | Service / worker |
|---|---|---|
| `ai-credit` | `AiCreditController` | `AiCreditService` |
| `auth` | `AuthController` | `AuthService`, `PasswordResetOtpDeliveryService`, `PermissionService`, `StaffAuthorizationService` |
| `auto-invest` | `AutoInvestController` | `AutoInvestService`, `AutoInvestMatchingService`, `AutoInvestWorkerService` |
| `banking` | `BankingController` | `BankingService` |
| `blockchain` | `ExplorerController` | `BlockchainService` |
| `borrower` | `BorrowerController` | `BorrowerService` |
| `contract` | `ContractController`, `ContractStaffController`, `InvestorContractController` | `ContractService`, `SmartCaReconciliationWorkerService` |
| `credit-score` | `CreditScoreController` | `CreditScoreService`, `OverdueCreditScoreService` |
| `ekyc` | `EkycController`, `EkycAdminController` | `EkycService` |
| `financial-movement` | — | `FinancialMovementService` |
| `fineract` | — | `FineractService` |
| `firebase` | — | `FirebaseAuthService` |
| `health` | `HealthController` | `HealthService` |
| `investment` | `InvestmentController`, `InvestmentStaffController`, `InvestorExitStaffController` | `InvestmentService`, `InvestorExitService` |
| `investor` | `InvestorController` | `InvestorService` |
| `investor-settlement` | `InvestorSettlementController`, `BorrowerInvestorSettlementController`, `InvestorSettlementStaffController` | `InvestorSettlementService` |
| `loan` | `LoanController`, `StaffLoanController`, `InvestorRescheduleVoteController`, `LoanSupportingDocumentController`, `StaffLoanSupportingDocumentController` | `LoanService`, `ReducingBalanceService`, `BorrowingCapacityService`, `BorrowerCreditHistoryDerivationService`, `CreditScoringRecoveryService`, `FundingLifecycleService`, `LoanRescheduleService`, `RescheduleResolutionService`, `LoanServicingSyncService`, `OverdueServicingService`, `LoanSupportingDocumentService`, `PlatformFeePolicyService`, `PlatformFeeSettlementService` |
| `notification` | `NotificationController` | `NotificationService` |
| `payment` | `PaymentController`, `PaymentStaffController`, `BorrowerPayoffController` | `PaymentService`, `InvestorRepaymentAllocationService` |
| `smart-ca` | `SmartCaController`, `SmartCaOAuthController` | `SmartCaAccountService`, `SmartCaOAuthService` |
| `staff` | `StaffAuthController`, `StaffUserController`, `StaffRolesController`, `StaffCustomerDirectoryController`, `StaffDashboardController`, `StaffAnalyticsController`, `StaffFinancialController`, `StaffStorageController`, `StaffGlobalSearchController`, `ExpansionController` | `StaffAuthService`, `StaffUserService`, `StaffRolesService`, `StaffCustomerDirectoryService`, `StaffDashboardService`, `StaffAnalyticsService`, `StaffGlobalSearchService`, `ExpansionService` |
| `system-settings` | `SystemSettingsController` | `SystemSettingsService`, `OverduePolicyService`, `LegalLendingPolicyService`, `DatabaseMaintenanceService` |
| `users` | — | — (`User` schema) |

`StaffAuthorizationService` thuộc module auth; staff module dùng qua `StaffAuthorizationModule`. Worker theo lịch/lifecycle được Nest khởi tạo từ provider của module tương ứng.

## Khởi động ứng dụng và bảo vệ request

```mermaid
classDiagram
direction LR
class AppModule
class UsersModule
class HealthModule
class AiCreditModule
class BorrowerModule
class InvestorModule
class CreditScoreModule
class FirebaseModule
class MongooseModule
class LoggerModule
class SecurityRateLimitModule
class AuthModule
class LoanModule
class InvestmentModule
class PaymentModule
class ContractModule
class StaffModule
class EkycModule
class AutoInvestModule
class InvestorSettlementModule
class FineractModule
class BankingModule
class BlockchainModule
class NotificationModule
class SystemSettingsModule
class FinancialMovementModule
class SmartCaModule
class JwtAuthGuard
class SecurityRateLimitGuard
class RolesGuard
class PrincipalTypeGuard
class PermissionsGuard
class GlobalExceptionFilter
class ResponseInterceptor

AppModule o-- MongooseModule : Mongo connection
AppModule o-- UsersModule
AppModule o-- HealthModule
AppModule o-- AiCreditModule
AppModule o-- LoggerModule
AppModule o-- SecurityRateLimitModule
AppModule o-- AuthModule
AppModule o-- BorrowerModule
AppModule o-- InvestorModule
AppModule o-- LoanModule
AppModule o-- InvestmentModule
AppModule o-- PaymentModule
AppModule o-- ContractModule
AppModule o-- StaffModule
AppModule o-- EkycModule
AppModule o-- AutoInvestModule
AppModule o-- InvestorSettlementModule
AppModule o-- FineractModule
AppModule o-- BankingModule
AppModule o-- BlockchainModule
AppModule o-- NotificationModule
AppModule o-- SystemSettingsModule
AppModule o-- FinancialMovementModule
AppModule o-- SmartCaModule
AppModule ..> JwtAuthGuard : APP_GUARD
AppModule ..> SecurityRateLimitGuard : APP_GUARD
AppModule ..> RolesGuard : APP_GUARD
AppModule ..> PrincipalTypeGuard : APP_GUARD
AppModule ..> PermissionsGuard : APP_GUARD
AppModule ..> GlobalExceptionFilter : global filter
AppModule ..> ResponseInterceptor : global interceptor
LoanModule ..> FineractModule
LoanModule ..> FinancialMovementModule
LoanModule ..> NotificationModule
EkycModule ..> NotificationModule
ContractModule ..> SmartCaModule
AuthModule ..> FirebaseModule
LoanModule ..> CreditScoreModule
InvestmentModule ..> LoanModule
PaymentModule ..> LoanModule
ContractModule ..> LoanModule
StaffModule ..> LoanModule
AutoInvestModule ..> InvestmentModule
InvestorSettlementModule ..> PaymentModule
```

Các module credit score và Firebase được nạp qua `LoanModule` và `AuthModule`; đây không phải import trực tiếp của `AppModule`. `main.ts` cấu hình prefix `api`, URI versioning, validation, CORS, Helmet, Swagger, exception filter và response interceptor.

## Danh tính, hồ sơ và eKYC

```mermaid
classDiagram
direction LR
class User {
  +id: string
  +phoneNumber: string
  +fullName: string
  +primaryRole: CustomerRoleCode
  +roles: CustomerRoleCode[]
  +status: CustomerUserStatus
  +ekycStatus: EkycStatus
}
class BorrowerProfile {
  +id: string
  +userId: string
  +monthlyIncome: Decimal128
  +homeOwnership: AiHomeOwnership
  +creditScore: number
}
class InvestorProfile {
  +id: string
  +userId: string
  +riskTolerance: RiskTolerance
  +investmentTier: InvestmentTier
}
class EkycProfile {
  +id: string
  +userId: string
  +status: EkycStatus
  +citizenIdMasked: string
  +faceMatchScore: Decimal128
  +reviewerId: string
}
class EkycSession {
  +id: string
  +profileId: string
  +providerSessionId: string
  +status: EkycStatus
}
class EkycDocument {
  +id: string
  +sessionId: string
  +side: EkycDocumentSide
  +storageReference: string
}
class EkycWebhookEvent {
  +id: string
  +sessionId: string
  +providerEventId: string
  +eventType: string
}
class CreditScoreHistory {
  +id: string
  +borrowerId: string
  +loanId: string
  +requestedDelta: number
  +ruleVersion: string
}
class PasswordResetOtp {
  +id: string
  +userId: string
  +requestId: string
}
class RefreshToken {
  +id: string
  +userId: string
  +tokenHash: string
}
class UserDevice {
  +id: string
  +userId: string
  +deviceId: string
}
class SmartOtpCredential {
  +id: string
  +userId: string
  +status: SmartOtpStatus
}
class RegistrationJob {
  +id: string
  +userId: string
  +status: RegistrationProvisioningStatus
}
class P2pDevelopmentCredential {
  +userId: string
  +passwordHash: string
}
class StaffUser {
  +id: string
  +status: StaffStatus
}
class StaffRefreshToken {
  +id: string
  +staffUserId: string
}
class EkycService
class BorrowerService
class InvestorService
class CreditScoreService
class OverdueCreditScoreService
class AiCreditService

User "1" --> "0..1" BorrowerProfile : userId duy nhất
User "1" --> "0..1" InvestorProfile : userId duy nhất
User "1" --> "0..1" EkycProfile : userId duy nhất
User "1" --> "0..*" PasswordResetOtp : userId
User "1" --> "0..*" RefreshToken : userId
User "1" --> "0..*" UserDevice : userId
User "1" --> "0..*" SmartOtpCredential : userId
User "1" --> "0..*" RegistrationJob : userId
User "1" --> "0..1" P2pDevelopmentCredential : userId
EkycProfile "1" --> "0..*" EkycSession : profileId
EkycSession "1" --> "0..*" EkycDocument : sessionId
EkycSession "1" --> "0..*" EkycWebhookEvent : sessionId
User "1" --> "0..*" CreditScoreHistory : borrowerId là userId
StaffUser "1" --> "0..*" StaffRefreshToken : staffUserId
EkycService ..> EkycProfile
EkycService ..> EkycSession
EkycService ..> EkycDocument
BorrowerService ..> BorrowerProfile
InvestorService ..> InvestorProfile
CreditScoreService ..> CreditScoreHistory
OverdueCreditScoreService ..> CreditScoreHistory
AiCreditService ..> BorrowerProfile
```

`User` giữ vai trò và trạng thái tài khoản; hồ sơ borrower/investor/eKYC được lưu ở collection riêng. `BorrowerProfile.creditScore` là điểm P2P nội bộ. Điểm kỹ thuật sinh từ model Python không thay thế điểm này và không tự quyết định duyệt khoản vay.

Các document xác thực và phân quyền khác: `RegistrationJob`, `RefreshToken`, `PasswordResetOtp`, `UserDevice`, `SmartOtpCredential`, `P2pDevelopmentCredential`, `RoleDefinition`, `PermissionDefinition`, `StaffRolePolicy`, `StaffUser`, `StaffRefreshToken`. Những lớp này được quản lý bởi `AuthService`, `PermissionService`, `StaffAuthorizationService` và `StaffAuthService`.

## Khoản vay và vòng đời servicing

```mermaid
classDiagram
direction LR
class Loan {
  +id: string
  +borrowerId: string
  +amount: Decimal128
  +fundedAmount: Decimal128
  +outstandingPrincipal: Decimal128
  +status: LoanStatus
  +decisionOutcome: LoanDecisionOutcome
  +aiScoringStatus: string
  +fineractLoanId: string
  +blockchainTxId: string
}
class User {
  +id: string
  +fullName: string
  +primaryRole: CustomerRoleCode
}
class LoanService
class FundingLifecycleService
class LoanServicingSyncService
class OverdueServicingService
class LoanRescheduleService
class RescheduleResolutionService
class BorrowingCapacityService
class BorrowerCreditExposure {
  +borrowerId: string
  +reservations: BorrowerCreditExposureReservation[]
}
class BorrowerCreditExposureReservation {
  +loanId: string
  +principal: number
}
class LoanSupportingDocument {
  +id: string
  +loanId: string
  +borrowerId: string
  +documentType: LoanSupportingDocumentType
  +storageObjectKey: string
  +status: LoanSupportingDocumentStatus
}
class OverdueLedger {
  +id: string
  +loanId: string
  +borrowerId: string
  +accruedAmount: number
  +outstandingAmount: number
  +collectionStatus: string
}
class PlatformFeeTransaction {
  +id: string
  +loanId: string
  +grossPrincipal: Decimal128
  +feeAmount: Decimal128
  +netDisbursement: Decimal128
  +status: string
}
class RescheduleRequest {
  +id: string
  +loanId: string
  +borrowerId: string
  +status: RescheduleRequestStatus
  +proposalHash: string
  +fineractRequestId: string
}
class RescheduleVote {
  +id: string
  +requestId: string
  +investorId: string
  +investmentId: string
  +decision: RescheduleVoteDecision
  +votingWeight: Decimal128
}
class RescheduleAddendum {
  +id: string
}
class RefundBatch {
  +id: string
  +loanId: string
  +reason: RefundReason
  +totalAmount: Decimal128
  +status: string
}
class RefundItem {
  +id: string
  +batchId: string
  +investmentId: string
  +investorId: string
  +amount: Decimal128
  +status: string
}

User "1" --> "0..*" Loan : borrowerId
User "1" --> "0..1" BorrowerCreditExposure : borrowerId
Loan "1" --> "0..*" LoanSupportingDocument : loanId
Loan "1" --> "0..*" OverdueLedger : loanId
Loan "1" --> "0..*" PlatformFeeTransaction : loanId
Loan "1" --> "0..*" RescheduleRequest : loanId
RescheduleRequest "1" --> "0..*" RescheduleVote : requestId
RescheduleRequest "1" --> "0..1" RescheduleAddendum : addendumId
Loan "1" --> "0..*" RefundBatch : loanId
RefundBatch "1" --> "0..*" RefundItem : batchId
LoanService ..> FundingLifecycleService
LoanService ..> BorrowingCapacityService
LoanService ..> LoanSupportingDocument
FundingLifecycleService ..> RefundBatch
FundingLifecycleService ..> RefundItem
LoanServicingSyncService ..> OverdueServicingService
OverdueServicingService ..> OverdueLedger
LoanRescheduleService ..> RescheduleRequest
RescheduleResolutionService ..> RescheduleVote
RescheduleResolutionService ..> RescheduleAddendum
BorrowingCapacityService ..> BorrowerCreditExposure
BorrowerCreditExposure *-- "0..*" BorrowerCreditExposureReservation : embedded
LoanService ..> FinancialMovementService
```

`Loan` is the central application/servicing aggregate. Schedule snapshots, decision snapshots, AI input snapshot, platform-fee terms and several provider statuses are embedded on the loan or reschedule document. `RescheduleScheduleItemSnapshot`, `RescheduleOutstandingSnapshot` and `RescheduleVoterSnapshot` are embedded value classes, not standalone collections.

Other loan services in source: `ReducingBalanceService`, `BorrowerCreditHistoryDerivationService`, `CreditScoringRecoveryService`, `PlatformFeePolicyService`, `PlatformFeeSettlementService`. They compute repayment terms, derive scoring input, retry/recover scoring and settle servicing amounts.

## Đầu tư, thanh toán và chuyển động tiền

```mermaid
classDiagram
direction LR
class Investment {
  +id: string
  +investorId: string
  +loanId: string
  +amount: Decimal128
  +principalReturned: Decimal128
  +status: InvestmentStatus
  +autoInvestConfigId: string
  +autoInvestExecutionId: string
}
class InvestorAcceptance {
  +id: string
  +investmentId: string
  +investorId: string
  +loanId: string
  +amount: Decimal128
  +acceptanceHash: string
}
class InvestmentService
class InvestorExitService
class InvestmentTransfer {
  +id: string
  +exitRequestId: string
  +investmentId: string
  +fromInvestorId: string
  +toInvestorId: string
  +principalTransferred: Decimal128
  +status: InvestmentTransferStatus
}
class InvestorExitRequest {
  +id: string
  +loanId: string
  +investmentId: string
  +sellerInvestorId: string
  +buyerInvestorId: string
  +status: InvestorExitStatus
}
class Payment {
  +id: string
  +userId: string
  +loanId: string
  +investmentId: string
  +type: PaymentType
  +status: PaymentStatus
  +amount: Decimal128
  +principalAmount: Decimal128
  +interestAmount: Decimal128
  +financialMovementId: string
}
class FinancialMovement {
  +id: string
  +type: FinancialMovementType
  +loanId: string
  +investmentId: string
  +fromUserId: string
  +toUserId: string
  +amount: Decimal128
  +status: FinancialMovementStatus
}
class PaymentService
class InvestorRepaymentAllocationService
class FinancialMovementService
class TransactionManagerService
class RefundBatch
class RefundItem
class AutoInvestConfig
class AutoInvestConfigVersion
class AutoInvestTermRange {
  +minMonths: number
  +maxMonths: number
}
class AutoInvestExecution {
  +id: string
  +configId: string
  +investorId: string
  +loanId: string
  +amount: Decimal128
  +status: string
}
class AutoInvestBudgetTransaction {
  +id: string
  +configId: string
  +investorId: string
  +amount: Decimal128
  +status: string
}
class InvestorSettlementRequest {
  +id: string
  +loanId: string
  +borrowerId: string
  +initiatorInvestorId: string
  +initiatingInvestmentId: string
  +paymentId: string
  +status: enum
}
class AutoInvestService
class AutoInvestMatchingService
class AutoInvestWorkerService
class Loan
class User {
  +id: string
  +fullName: string
}

Loan "1" --> "0..*" Investment : loanId
User "1" --> "0..*" Investment : investorId
Investment "1" --> "0..1" InvestorAcceptance : investorAcceptanceId
Investment "1" --> "0..*" InvestorExitRequest : investmentId
InvestorExitRequest "1" --> "0..1" InvestmentTransfer : transferId
InvestmentTransfer "0..*" --> "0..1" FinancialMovement : paymentMovementId / payoutMovementId
Loan "1" --> "0..*" Payment : loanId
Loan "1" --> "0..*" FinancialMovement : loanId
User "1" --> "0..*" Payment : userId
Investment "0..1" --> "0..*" Payment : investmentId
Payment "0..*" --> "0..1" FinancialMovement : financialMovementId
FinancialMovement "0..*" --> "0..1" Investment : investmentId
RefundBatch "1" --> "0..*" RefundItem : batchId
AutoInvestConfig "0..1" --> "0..*" Investment : autoInvestConfigId
AutoInvestExecution "0..1" --> "0..*" Investment : autoInvestExecutionId
AutoInvestConfig "1" --> "0..*" AutoInvestConfigVersion : mandateCode = mandateId
AutoInvestConfig *-- "1..*" AutoInvestTermRange : embedded termRanges
AutoInvestConfigVersion *-- "1..*" AutoInvestTermRange : embedded termRanges
AutoInvestConfig "1" --> "0..*" AutoInvestExecution : configId
AutoInvestConfig "1" --> "0..*" AutoInvestBudgetTransaction : configId
Loan "1" --> "0..*" InvestorSettlementRequest : loanId
User "1" --> "0..*" InvestorSettlementRequest : borrowerId / initiatorInvestorId
Investment "1" --> "0..*" InvestorSettlementRequest : initiatingInvestmentId
InvestorSettlementRequest "0..*" --> "0..1" Payment : paymentId
AutoInvestService ..> AutoInvestMatchingService
AutoInvestWorkerService ..> AutoInvestService
AutoInvestMatchingService ..> Loan
AutoInvestMatchingService ..> Investment
PaymentService ..> InvestorRepaymentAllocationService
PaymentService ..> FinancialMovement
InvestmentService ..> FinancialMovementService
InvestmentService ..> TransactionManagerService
```

`Payment.settlementAllocations` và các danh sách áp dụng lãi/hoàn tiền trong `Investment` là dữ liệu nhúng. `AutoInvestConfig` giữ mandate và hạn mức hiện hành; `AutoInvestConfigVersion` lưu phiên bản bất biến; execution nối một lần ghép với khoản vay/đầu tư. `InvestorExitRequest` và `InvestmentTransfer` biểu diễn yêu cầu thoái vốn và kết quả chuyển phần sở hữu.

`InvestorSettlementRequest` là quy trình tất toán trước hạn do nhà đầu tư khởi xướng: nó tham chiếu `loanId`, `borrowerId`, `initiatorInvestorId`, `initiatingInvestmentId`, và `paymentId`; snapshot quyền sở hữu, phiếu biểu quyết, quote và agreement được nhúng trong request. `InvestorSettlementService` điều phối cùng `PaymentService`, `InvestmentService`, `FinancialMovementService` và `NotificationService`.

## Hợp đồng, ký số và dịch vụ dùng chung

```mermaid
classDiagram
direction LR
class Contract {
  +id: string
  +userId: string
  +loanId: string
  +investmentId: string
  +type: ContractType
  +scope: string
  +version: number
  +status: ContractStatus
  +documentHash: string
  +signedContractHash: string
  +blockchainTxId: string
}
class SmartCaSigningTransaction {
  +id: string
  +borrowerId: string
  +loanId: string
  +contractId: string
  +contractHash: string
  +status: SmartCaTransactionStatus
  +provider: string
}
class SmartCaConnection {
  +id: string
  +userId: string
  +providerSubject: string
  +status: string
}
class SmartCaOAuthState {
  +id: string
  +userId: string
  +stateHash: string
}
class ContractService
class SmartCaReconciliationWorkerService
class SmartCaAccountService
class SmartCaOAuthService
class BlockchainService
class AuditLog
class ObjectStorageService
class User
class Loan
class Investment

Contract "1" --> "0..*" SmartCaSigningTransaction : contractId
User "1" --> "0..*" Contract : userId
Loan "0..1" --> "0..*" Contract : loanId
Investment "0..1" --> "0..*" Contract : investmentId
User "1" --> "0..1" SmartCaConnection : userId
User "1" --> "0..*" SmartCaOAuthState : userId
ContractService ..> SmartCaSigningTransaction
ContractService ..> SmartCaAccountService
ContractService ..> BlockchainService
ContractService ..> ObjectStorageService
SmartCaReconciliationWorkerService ..> SmartCaSigningTransaction
SmartCaOAuthService ..> SmartCaConnection
ContractService ..> AuditLog
```

`Contract` giữ phiên bản, hash, tham chiếu tài liệu và bằng chứng chữ ký. Snapshot chấp thuận của borrower/investor được giữ trong hợp đồng; bản canonical của chấp thuận investor là `InvestorAcceptance`. Token OAuth của SmartCA được mã hóa ở `SmartCaConnection`. `AuditLog` là schema hạ tầng dùng bởi nhiều module.

## Dữ liệu nền, core banking và staff

```mermaid
classDiagram
direction LR
class User {
  +id: string
  +primaryRole: CustomerRoleCode
  +status: CustomerUserStatus
}
class FineractClientMapping {
  +userId: string
  +clientId: string
  +syncStatus: string
}
class SavingsAccount {
  +userId: string
  +fineractClientId: string
  +fineractSavingsAccountId: string
  +status: string
}
class FineractService
class BankingService
class FineractClientApi {
  <<interface>>
}
class FinancialMovement {
  +id: string
  +loanId: string
  +investmentId: string
  +fromUserId: string
  +toUserId: string
  +amount: Decimal128
  +status: FinancialMovementStatus
}
class FinancialMovementService
class TransactionManagerService
class DatabaseModule
class Notification {
  +id: string
  +userId: string
  +type: string
  +readAt: Date
}
class NotificationService
class SystemSetting {
  +section: SettingsSection
  +value: object
  +revision: number
}
class OverduePolicyVersion {
  +version: string
  +legalPolicyVersion: string
  +configuration: OverdueConfiguration
}
class SystemSettingsService
class OverduePolicyService
class StaffUser {
  +id: string
  +status: StaffStatus
}
class StaffRefreshToken {
  +id: string
  +staffUserId: string
}
class RoleDefinition {
  +code: RoleCode
  +permissions: PermissionCode[]
}
class PermissionDefinition
class StaffRolePolicy {
  +role: StaffRole
  +permissions: Permission[]
  +revision: number
}
class AuditLog

User "1" --> "0..*" FineractClientMapping : userId
User "1" --> "0..*" SavingsAccount : userId
FineractService --> FineractClientApi
BankingService --> FineractClientApi
FinancialMovementService ..> FinancialMovement
FinancialMovement ..> FineractClientApi : provider account IDs
DatabaseModule ..> TransactionManagerService
User "1" --> "0..*" Notification : userId
NotificationService ..> Notification
SystemSettingsService ..> SystemSetting
OverduePolicyService ..> OverduePolicyVersion
StaffUser "1" --> "0..*" StaffRefreshToken : staffUserId
RoleDefinition ..> PermissionDefinition : permission codes
StaffRolePolicy ..> PermissionDefinition : permission codes
```

`SavingsAccount` là tên model canonical trong collection `savings_accounts`; module banking xuất alias tương thích `FineractSavingsAccountMapping` cho cùng model. `SystemSetting` giữ các section cấu hình; các phiên bản overdue được lưu riêng để giữ lịch sử policy. Role/permission catalogs khách hàng và staff tách nhau; `StaffRolePolicy` là policy quyền staff đang dùng, còn `RoleDefinition`/`PermissionDefinition` là catalog khác.

## Cổng tích hợp NestJS

Các interface dưới đây là ranh giới dependency injection để backend chọn provider cấu hình được. Các class cụ thể nằm trong `backend/src/integrations`.

```mermaid
classDiagram
direction LR
class IntegrationsModule
class ConfigService
class AuthService
class IdentityProviderClient {
  <<interface>>
}
class DevelopmentIdentityProviderClient
class KeycloakIdentityProviderClient
class FineractService
class BankingService
class FineractClientApi {
  <<interface>>
}
class DevelopmentFineractClient
class FineractHttpClient
class EkycService
class EkycProviderClient {
  <<interface>>
}
class RemoteEkycProviderClient
class LoanService
class CreditScoringPort {
  <<interface>>
}
class HttpCreditScoringAdapter
class DevelopmentCreditScoringAdapter
class DisabledCreditScoringAdapter
class ContractService
class SmartCaSigningProvider {
  <<interface>>
}
class MockSmartCaSigningProvider
class VnptSmartCaSigningProvider
class KeycloakAccessTokenService
class SmartCaHttpClient
class ObjectStorageService

AuthService --> IdentityProviderClient
IdentityProviderClient <|.. DevelopmentIdentityProviderClient
IdentityProviderClient <|.. KeycloakIdentityProviderClient
FineractService --> FineractClientApi
FineractClientApi <|.. DevelopmentFineractClient
FineractClientApi <|.. FineractHttpClient
EkycService --> EkycProviderClient
EkycProviderClient <|.. RemoteEkycProviderClient
LoanService --> CreditScoringPort
CreditScoringPort <|.. HttpCreditScoringAdapter
CreditScoringPort <|.. DevelopmentCreditScoringAdapter
CreditScoringPort <|.. DisabledCreditScoringAdapter
ContractService --> SmartCaSigningProvider
SmartCaSigningProvider <|.. MockSmartCaSigningProvider
SmartCaSigningProvider <|.. VnptSmartCaSigningProvider
KeycloakIdentityProviderClient ..> KeycloakAccessTokenService
VnptSmartCaSigningProvider ..> SmartCaHttpClient
ContractService ..> ObjectStorageService
IntegrationsModule ..> ConfigService : provider selection
IntegrationsModule ..> DevelopmentIdentityProviderClient
IntegrationsModule ..> KeycloakIdentityProviderClient
IntegrationsModule ..> DevelopmentFineractClient
IntegrationsModule ..> FineractHttpClient
IntegrationsModule ..> RemoteEkycProviderClient
IntegrationsModule ..> HttpCreditScoringAdapter
IntegrationsModule ..> DevelopmentCreditScoringAdapter
IntegrationsModule ..> DisabledCreditScoringAdapter
IntegrationsModule ..> MockSmartCaSigningProvider
IntegrationsModule ..> VnptSmartCaSigningProvider
BankingService --> FineractClientApi
```

Các tích hợp HTTP đi tới Keycloak, eKYC Flask, credit scoring FastAPI, Apache Fineract, VNPT SmartCA và object storage S3-compatible. Blockchain dùng `BlockchainService` gọi gateway REST hiện có. `FirebaseAuthService` xử lý luồng Firebase riêng; `BankingService` dùng cổng Fineract cho tài khoản/luân chuyển tiền.

## Các service backend đi kèm

### Credit scoring — FastAPI

```mermaid
classDiagram
direction LR
class FastAPIApp {
  <<module>>
}
class CreditInput {
  +person_age: int
  +person_income: float
  +person_home_ownership: Literal
  +loan_amnt: float
  +loan_int_rate: float
  +loan_intent: Literal
}
class CreditPredictionOutput {
  +predicted_status: int
  +default_probability: float
  +credit_score: int
  +risk_level: string
  +recommendation: string
  +model_version: string
}
class PredictorService
class PredictorUnavailableError
FastAPIApp ..> CreditInput : POST /predict
FastAPIApp ..> PredictorService
PredictorService ..> CreditInput
PredictorService ..> CreditPredictionOutput
PredictorService ..> PredictorUnavailableError
```

`main.py` cung cấp `/health`, `/ready`, `/predict` và kiểm tra internal API key. `PredictorService` nạp model/encoder/metadata, xác thực checksum, tiền xử lý feature và trả xác suất vỡ nợ. Chuyển đổi đơn vị VND sang đơn vị model nằm trong `preprocessing_contract.py`/`PredictorService`; kết quả là hỗ trợ quyết định, không phải kết quả phê duyệt.

### Scorecard Django và plugin Fineract

```mermaid
classDiagram
direction LR
class AlgorithmViewSet
class DatasetViewSet
class PredictionRequestViewSet
class Dataset {
  +name: string
  +region: string
}
class Algorithm {
  +classifier: string
  +version: string
  +status: string
  +dataset: Dataset
}
class PredictionRequest {
  +input: JSON
  +response: JSON
  +prediction: string
  +algorithm: Algorithm
}
class AlgorithmSerializer
class DatasetSerializer
class PredictionRequestSerializer
class MLRegistry
class Classifier
class RandomForestClassifier
class SVC
class MLP
class GradientBoostClassifier
class VietnamClassifier
class VietnamRandomForestClassifier
class VietnamGradientBoostingClassifier
class CreditScorecardAssemblerImpl
class CreditScorecardReadPlatformServiceImpl
class CreditScorecardWritePlatformServiceImpl
class CreditScorecardFeatureDropdownReadPlatformService {
  <<interface>>
}
class CreditScorecardFeatureDropdownReadPlatformServiceImpl

Dataset "0..1" <-- "0..*" Algorithm : optional dataset
Algorithm "0..1" <-- "0..*" PredictionRequest : algorithm
AlgorithmViewSet ..> AlgorithmSerializer
AlgorithmViewSet ..> Dataset
AlgorithmViewSet ..> PredictionRequest
DatasetViewSet ..> DatasetSerializer
DatasetViewSet ..> Dataset
PredictionRequestViewSet ..> PredictionRequestSerializer
PredictionRequestViewSet ..> PredictionRequest
MLRegistry ..> Classifier : model registry
Classifier <|-- RandomForestClassifier
Classifier <|-- SVC
Classifier <|-- MLP
Classifier <|-- GradientBoostClassifier
VietnamClassifier <|-- VietnamRandomForestClassifier
VietnamClassifier <|-- VietnamGradientBoostingClassifier
CreditScorecardFeatureDropdownReadPlatformService <|.. CreditScorecardFeatureDropdownReadPlatformServiceImpl
CreditScorecardAssemblerImpl ..> CreditScorecardReadPlatformServiceImpl
CreditScorecardWritePlatformServiceImpl ..> CreditScorecardAssemblerImpl
```

`fineract/fineract-s-dev` có API Django REST cho algorithms/datasets/requests và lưu model catalog/requests trong các model `Algorithm`, `Dataset`, `PredictionRequest`. Plugin Java mở rộng Apache Fineract với scorecard loan. Root README xác nhận `credit_scoring_api` và service này là thành phần riêng; sơ đồ **không** nối chúng với nhau hoặc giả định NestJS gọi scorecard Django.

### eKYC — Flask

```mermaid
classDiagram
direction LR
class FlaskApiBlueprint {
  <<module>>
}
class CommonService
class EKYCResource
class EKYCService
class FaceVerifier
class FaceOrientationDetector
class MiniFASNetV2
class ConvBn
class ConvBnPrelu
class MiniFASNetBlock
FlaskApiBlueprint ..> CommonService : health-check
FlaskApiBlueprint ..> EKYCService : OCR / liveness routes
EKYCService --> EKYCResource : shared models and lock
EKYCService --> FaceVerifier : face match
EKYCService --> FaceOrientationDetector : pose check
EKYCResource ..> MiniFASNetV2 : PyTorch fallback
MiniFASNetV2 *-- MiniFASNetBlock
MiniFASNetBlock *-- ConvBn
MiniFASNetBlock *-- ConvBnPrelu
```

Các endpoint được đăng ký từ controller functions: `health_check`, `front_verify`, `back_verify`, `orientation_step`, `ekyc_verify` và `hybrid_liveness`. `EKYCResource` khởi tạo/chia sẻ detector, OCR, liveness và model; `EKYCService` thực hiện OCR, phát hiện hướng, face matching và hybrid liveness. Khi có artifact phù hợp, anti-spoofing ưu tiên ONNX; `MiniFASNetV2` là nhánh PyTorch.

### Blockchain — Hyperledger Fabric

```mermaid
classDiagram
direction LR
class BlockchainService
class FabricRestGatewayModule {
  <<module>>
}
class LoanContract
class LedgerRepository
class RuleEngine
class PenaltyEngine
class FabricContractBase {
  <<external superclass>>
}
class LoanLedgerState
class LoanApplicationEvidence
class LoanFunding
class LoanDisbursement
class LoanRepayment
class PenaltyPolicy
class Penalty
FabricContractBase <|-- LoanContract
BlockchainService ..> FabricRestGatewayModule : authenticated REST
FabricRestGatewayModule ..> LoanContract : Fabric Gateway transaction
LoanContract --> LedgerRepository
LoanContract --> RuleEngine
LoanContract --> PenaltyEngine
LedgerRepository ..> LoanLedgerState : world state JSON
LoanContract ..> LoanApplicationEvidence
LoanContract ..> LoanFunding
LoanContract ..> LoanDisbursement
LoanContract ..> LoanRepayment
PenaltyEngine ..> PenaltyPolicy
PenaltyEngine ..> Penalty
```

`LoanContract` cung cấp transaction cho loan lifecycle/evidence; `LedgerRepository` đọc/ghi world state. Gateway trong `blockchain/gateway` là lớp REST/SDK nối NestJS với Fabric. Các lớp `LoanLedgerState`, `LoanFunding`… ở sơ đồ biểu diễn document JSON trên ledger, không phải class declaration riêng trong JavaScript.

## Đường dẫn source chính

- [AppModule](src/app.module.ts), [bootstrap HTTP](src/main.ts)
- [Loan schema](src/modules/loan/schemas/loan.schema.ts), [LoanService](src/modules/loan/loan.service.ts)
- [Investment schema](src/modules/investment/schemas/investment.schema.ts), [Payment schema](src/modules/payment/schemas/payment.schema.ts)
- [Contract schema](src/modules/contract/schemas/contract.schema.ts), [eKYC schemas](src/modules/ekyc/schemas)
- [Integration contracts](src/integrations/integration.types.ts), [provider wiring](src/integrations/integrations.module.ts)
- [Credit scoring API](../credit_scoring_api/src), [eKYC service](../ekyc_service/ekyc), [Django scorecard](../fineract/fineract-s-dev/api), [Fineract scorecard plugin](../fineract/fineract-s-dev/scorecard-plugin/src/main/java), [Fabric chaincode](../blockchain/chaincode/p2p-loan/lib)
