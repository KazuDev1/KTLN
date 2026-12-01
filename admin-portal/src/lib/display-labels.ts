import { formatDate, formatMoney, loanStatusLabel } from "./business-format";

export const fieldLabels: Record<string, string> = {
  id: "Mã", _id: "Mã", value: "Giá trị", label: "Chỉ tiêu", name: "Tên", description: "Mô tả",
  status: "Trạng thái", repaymentStatus: "Trạng thái trả nợ", balanceStatus: "Tình trạng xác minh số dư",
  createdAt: "Ngày tạo", updatedAt: "Ngày cập nhật", submittedAt: "Ngày nộp hồ sơ", approvedAt: "Ngày phê duyệt",
  completedAt: "Ngày hoàn tất", actualDisbursementDate: "Ngày giải ngân thực tế", actualDisbursementAt: "Ngày giải ngân thực tế",
  fundedAt: "Ngày đủ vốn", fundingStartedAt: "Ngày bắt đầu gọi vốn", fundingExpiresAt: "Hạn gọi vốn",
  postedAt: "Ngày ghi nhận", lastEventAt: "Giao dịch gần nhất", lastSyncedAt: "Đồng bộ gần nhất", asOf: "Thời điểm dữ liệu",
  source: "Nguồn dữ liệu", timeBasis: "Phạm vi thời gian", currency: "Tiền tệ", amount: "Số tiền",
  fundedAmount: "Vốn đã gọi", reservedFundingAmount: "Vốn đang giữ chỗ", remainingFundingAmount: "Vốn còn thiếu", remainingAmount: "Số tiền còn thiếu",
  outstandingPrincipal: "Dư nợ gốc", principalAmount: "Tiền gốc", interestAmount: "Tiền lãi", feeAmount: "Phí", penaltyAmount: "Tiền phạt",
  earlySettlementFeeAmount: "Phí / bù đắp tất toán sớm", grossPrincipal: "Gốc giải ngân", netDisbursement: "Thực giải ngân",
  principalReturned: "Gốc đã hoàn trả", interestReceived: "Lãi đã nhận", primaryCapitalContribution: "Vốn góp ban đầu",
  loanId: "Mã khoản vay", borrowerId: "Mã người vay", investorId: "Mã nhà đầu tư", investmentId: "Mã khoản đầu tư",
  customerId: "Mã khách hàng", userId: "Mã người dùng", targetId: "Mã đối tượng", entityId: "Mã đối tượng",
  loanProductId: "Mã sản phẩm vay", fineractLoanId: "Mã khoản vay Fineract", fineractClientId: "Mã khách hàng Fineract",
  fineractRepaymentTransactionId: "Mã thu nợ Fineract", providerTransactionId: "Mã giao dịch nguồn", financialMovementId: "Mã biến động tài chính",
  borrowerRepaymentId: "Mã giao dịch trả nợ", idempotencyKey: "Mã chống xử lý trùng", repaymentMode: "Hình thức trả nợ",
  disbursementStatus: "Trạng thái giải ngân", cancellationReason: "Lý do hủy", platformFeePolicyVersion: "Phiên bản chính sách phí",
  overdueTierId: "Nhóm quá hạn", penaltyRuleVersion: "Phiên bản quy tắc phạt", type: "Loại", kind: "Loại nghiệp vụ", priority: "Ưu tiên",
  occurredAt: "Thời điểm phát sinh", href: "Liên kết", count: "Số lượng", total: "Tổng", page: "Trang", limit: "Số dòng mỗi trang",
  dueDate: "Ngày đến hạn", signedAt: "Ngày ký", observedAt: "Ngày quan sát", generatedAt: "Ngày lập", fromDate: "Từ ngày",
  enabled: "Được bật", running: "Đang chạy", version: "Phiên bản", code: "Mã", action: "Hành động", result: "Kết quả",
  actorUserId: "Mã người thực hiện", actorId: "Người thực hiện", targetType: "Loại đối tượng", title: "Tiêu đề", note: "Ghi chú",
  accountNo: "Số tài khoản", balance: "Số dư", netAmount: "Số tiền thực nhận", totalAmount: "Tổng tiền", amountBasis: "Phạm vi số tiền",
  mismatch: "Kết quả so sánh", reconciliationStatus: "Trạng thái đối soát", readAt: "Ngày đã đọc", localStatus: "Trạng thái tại hệ thống", coreStatus: "Trạng thái nguồn",
  assigneeId: "Nhân viên phụ trách", requirement: "Yêu cầu", displayOrder: "Thứ tự", productReference: "Tham chiếu sản phẩm",
  fullName: "Họ tên", username: "Tên đăng nhập", email: "Email", phoneNumber: "Số điện thoại", role: "Vai trò", roles: "Vai trò",
  productId: "Mã sản phẩm", shortName: "Tên rút gọn", active: "Đang hoạt động", interestRatePerPeriod: "Lãi suất mỗi kỳ",
  annualInterestRate: "Lãi suất năm", numberOfRepayments: "Số kỳ trả nợ", repaymentEvery: "Khoảng cách kỳ trả nợ",
  principal: "Tiền gốc", minPrincipal: "Tiền gốc tối thiểu", maxPrincipal: "Tiền gốc tối đa",
  savingsProductId: "Mã sản phẩm tiết kiệm", savingsAccountId: "Mã tài khoản tiết kiệm", bankName: "Ngân hàng", isDefault: "Tài khoản mặc định",
  revision: "Lần sửa đổi", legalPolicyVersion: "Phiên bản chính sách pháp lý", configuration: "Cấu hình",
  platformFeeVersion: "Phiên bản phí nền tảng", overdueRule: "Quy tắc quá hạn", loanRiskVersion: "Phiên bản chính sách rủi ro",
  disbursementPolicyVersion: "Phiên bản chính sách giải ngân", loanCount: "Số khoản vay", firstObserved: "Lần quan sát đầu", lastObserved: "Lần quan sát gần nhất",
  runtimeStatus: "Trạng thái tác vụ", reason: "Lý do", sourceStatus: "Trạng thái nguồn", effectiveAt: "Ngày hiệu lực", expiresAt: "Ngày hết hạn",
  fromUserId: "Mã bên chuyển", toUserId: "Mã bên nhận", movementId: "Mã giao dịch", errorCode: "Mã lỗi", failureCode: "Mã lỗi",
  signatureHash: "Mã băm chữ ký", transactionHash: "Mã băm giao dịch", blockNumber: "Số khối", contractId: "Mã hợp đồng",
  requestId: "Mã yêu cầu", settlementRequestId: "Mã đề nghị tất toán", transferId: "Mã chuyển nhượng", statusCode: "Mã trạng thái",
  contentType: "Loại nội dung", mimeType: "Định dạng tệp", fileSize: "Dung lượng tệp", objectKey: "Khóa lưu trữ", documentId: "Mã tài liệu",
};
const statuses: Record<string, string> = {
  AVAILABLE: "Có dữ liệu", UNAVAILABLE: "Chưa có dữ liệu", UNVERIFIED_PROVIDER_FRESHNESS: "Chưa xác minh dữ liệu nguồn",
  STALE: "Dữ liệu chưa cập nhật", PENDING: "Đang chờ xử lý", APPROVED: "Đã phê duyệt", REJECTED: "Đã từ chối",
  COMPLETED: "Hoàn tất", FAILED: "Thất bại", CANCELLED: "Đã hủy", DEFAULTED: "Nợ xấu", ACTIVE: "Đang hoạt động",
  REPAID: "Đã tất toán", SETTLED: "Đã tất toán", FUNDING: "Đang gọi vốn", FUNDED: "Đã đủ vốn", CONFIRMED: "Đã xác nhận",
  TRANSFERRED: "Đã chuyển nhượng", UNDER_REVIEW: "Đang xem xét", IN_REVIEW: "Đang xem xét", NOT_STARTED: "Chưa xác thực",
  RECONCILIATION_REQUIRED: "Cần đối soát", POSTED: "Đã ghi nhận", PROCESSING: "Đang xử lý", RESERVED: "Đang giữ chỗ",
  EXPIRED: "Hết hạn", OPEN: "Mở", CLOSED: "Đã đóng", RESOLVED: "Đã giải quyết", WAITING_FOR_INFORMATION: "Chờ bổ sung thông tin",
  DISABLED: "Đã vô hiệu hóa", RUNNING: "Đang chạy", IDLE: "Chưa chạy", SUCCESS: "Thành công", SUCCEEDED: "Thành công",
  OPTIONAL: "Tùy chọn", REQUIRED: "Bắt buộc", PRIMARY: "Góp vốn ban đầu", SECONDARY_TRANSFER: "Nhận chuyển nhượng",
  EARLY_SETTLEMENT: "Tất toán trước hạn", SCHEDULED: "Theo kỳ", REGULAR: "Theo kỳ", REPAYMENT: "Thu nợ",
  INVESTOR_RETURN: "Chi trả nhà đầu tư", BORROWER_DISBURSEMENT: "Giải ngân cho người vay", REFUND: "Hoàn tiền", PAYOUT: "Chi trả",
  PLATFORM_FEE: "Phí nền tảng", PRINCIPAL: "Tiền gốc", INTEREST: "Tiền lãi", PENALTY: "Tiền phạt",
  LOAN: "Khoản vay", PAYMENT: "Thanh toán", INVESTMENT: "Khoản đầu tư", CONTRACT: "Hợp đồng", LOAN_REVIEW: "Xét duyệt hồ sơ vay",
  EKYC_REVIEW: "Duyệt định danh", DISBURSEMENT: "Giải ngân", OVERDUE: "Quá hạn", INVESTOR_EXIT: "Chuyển nhượng đầu tư",
  INVESTOR_SETTLEMENT: "Tất toán khoản đầu tư", MOVEMENT: "Biến động tài chính", FUNDING_DEADLINE: "Hạn gọi vốn",
  INVESTOR_VOTING: "Nhà đầu tư đang biểu quyết", WAITING_BORROWER: "Chờ người vay phản hồi", BORROWER_REJECTED: "Người vay từ chối",
  REJECTED_BY_INVESTORS: "Nhà đầu tư từ chối", SETTLING: "Đang tất toán", STALE_REQUIRES_REVIEW: "Dữ liệu thay đổi, cần xem xét lại",
  LISTED: "Đang chào chuyển nhượng", WAITING_BUYER: "Chờ bên mua", WAITING_SELLER: "Chờ bên bán", ACCEPTED: "Đã chấp nhận",
  FULL: "Toàn bộ", PARTIAL: "Một phần", MANUAL: "Thủ công", AUTOMATIC: "Tự động", AUTO: "Tự động",
  APPROVE: "Phê duyệt", REJECT: "Từ chối", REQUEST_UPDATE: "Yêu cầu bổ sung", REFUNDED: "Đã hoàn tiền", REVERSED: "Đã đảo giao dịch",
  ADMIN: "Quản trị viên", EMPLOYEE: "Nhân viên", BORROWER: "Người vay", INVESTOR: "Nhà đầu tư", LENDER: "Bên cho vay",
  MISSING: "Chưa có dữ liệu", CREATED: "Đã tạo", UPDATED: "Đã cập nhật", DRAFT_CREATED: "Đã tạo bản nháp", DRAFT_EDITED: "Đã sửa bản nháp",
  NOT_RUNNING: "Chưa chạy", UNKNOWN: "Chưa xác định", DISBURSED: "Đã giải ngân", PAID: "Đã thanh toán", UNPAID: "Chưa thanh toán",
  MATCHED: "Khớp nguồn", MISMATCH: "Chênh lệch nguồn", UNVERIFIED: "Chưa xác minh", LOCAL: "Dữ liệu tại hệ thống",
  LOCAL_DATABASE_RESET: "Đặt lại cơ sở dữ liệu cục bộ", SYSTEM_SETTINGS_UPDATED: "Cập nhật cài đặt hệ thống",
  LOAN_APPLICATION_CONTRACT_GENERATED: "Lập hợp đồng hồ sơ vay", LOAN_APPLICATION_SIGN: "Ký hồ sơ vay",
  LOAN_APPLICATION_SMART_CA_TRANSACTION_CREATED: "Tạo giao dịch ký SmartCA", LOAN_APPLICATION_SMART_CA_SIGNED: "Ký hồ sơ vay bằng SmartCA",
  CONTRACT_SIGNED: "Đã ký hợp đồng", FUNDED_ORCHESTRATION_DEFERRED: "Hoãn điều phối khoản vay đã đủ vốn", LOAN_FUNDING_EXTENDED: "Gia hạn gọi vốn",
  INVESTOR_TRANSFER_MVP_V1: "Quy chế chuyển nhượng v1", TRANSACTION_PIN_AND_SMART_OTP: "Mã PIN giao dịch & Smart OTP",
  SMART_OTP: "Smart OTP", TRANSACTION_PIN: "Mã PIN giao dịch", INVESTOR_REQUEST: "Đề nghị từ nhà đầu tư",
  INVESTMENT_TRANSFER_PAYMENT: "Thanh toán chuyển nhượng đầu tư", INVESTMENT_TRANSFER_PAYOUT: "Chi trả tiền bán đầu tư",
  INVESTOR_TRANSFER: "Chuyển nhượng đầu tư", SAVINGS_ACCOUNT_NOT_ACTIVE: "Tài khoản nhận tiền chưa kích hoạt",
  EARLY_SETTLEMENT_QUOTE: "Dự toán tất toán sớm", BORROWER_DECISION: "Quyết định của người vay",
  PAYMENT_PENDING: "Chờ thanh toán", TRANSFER_PENDING: "Chờ chuyển nhượng",
};
const sources: Record<string, string> = {
  "funding-lifecycle": "Quản lý vòng đời gọi vốn", "loan-servicing": "Theo dõi trả nợ", "credit-scoring-recovery": "Khôi phục đánh giá tín dụng", "auto-invest": "Đầu tư tự động",
  "Funding warnings, expiration and refund batches": "Cảnh báo gọi vốn, xử lý hết hạn và các đợt hoàn tiền",
  "Fineract servicing / overdue reconciliation": "Theo dõi trả nợ và đối soát quá hạn với Fineract",
  "Resume pending credit assessments": "Tiếp tục các đánh giá tín dụng đang chờ",
  "Automatic matching of funding loans": "Tự động ghép vốn với các khoản vay đang gọi vốn",
  "VND records only for monetary metrics": "Toàn bộ giao dịch bằng đồng Việt Nam (VND) hợp lệ trên hệ thống",
  "Canonical idempotency/provider reference; one source per economic event": "Mỗi giao dịch chỉ ghi nhận một lần duy nhất theo mã chống trùng hoặc mã tham chiếu chuẩn của hệ thống",
  "Exclude non-completed, REVERSED, REFUNDED and repaymentRefunded records; no synthetic reversal history": "Tự động loại trừ các giao dịch chưa hoàn tất, giao dịch đã bị hủy hoặc hoàn tiền",
  "Authoritative Fineract disbursement events (not persisted)": "Dữ liệu sự kiện giải ngân gốc từ Fineract (Chưa đồng bộ)",
  "Fee-ledger grossPrincipal is settlement context, not a complete authoritative disbursement population; core verification unavailable": "Sổ phí chỉ ghi nhận phí sau giải ngân, chưa có mô hình sự kiện giải ngân gốc từ Fineract để đối soát tự động",
  "sum feeAmount POSTED; fee configuration is excluded": "Tổng phí nền tảng từ các giao dịch đã ghi nhận thành công; không tính cấu hình phí dự kiến",
  "sum COMPLETED BORROWER_DISBURSEMENT; gross and net are independent": "Tổng số tiền thực chuyển đến tài khoản người vay từ các lệnh giải ngân đã hoàn tất thành công",
  "Live servicing balance requires per-loan provider synchronization evidence; no such timestamp is persisted": "Chưa có bằng chứng đồng bộ dư nợ từ hệ thống lõi. Chưa thể xác nhận số dư hiện tại.",
  "FUNDING snapshot; fundedAmount excludes secondary transfers; reserved is separate": "Số liệu thời điểm từ các hồ sơ vay đang gọi vốn; vốn đã gọi không tính giao dịch chuyển nhượng thứ cấp, tiền giữ chỗ được quản lý riêng",
  "Source query failed; value is unknown": "Truy vấn nguồn dữ liệu thất bại; chưa thể xác định giá trị",
  loans: "Khoản vay", payments: "Giao dịch thanh toán", investments: "Khoản đầu tư", financial_movements: "Biến động tài chính",
  platform_fee_transactions: "Giao dịch phí nền tảng", SELECTED_PERIOD: "Trong kỳ đã chọn", CURRENT_SNAPSHOT: "Dữ liệu tại thời điểm hiện tại",
  "all history; completedAt": "Toàn bộ lịch sử, theo ngày hoàn tất",
  "createdAt; current lifecycle, not historical balance": "Theo ngày tạo; trạng thái hiện tại, không phải số dư lịch sử",
  "fundingStartedAt; current funding state": "Theo ngày bắt đầu gọi vốn; trạng thái gọi vốn hiện tại",
  "createdAt; position balances are current snapshots": "Theo ngày tạo; số dư khoản đầu tư tại thời điểm hiện tại",
  "postedAt; platform fees only, recipient of other fees is unverified": "Theo ngày ghi nhận; chỉ gồm phí nền tảng, chưa xác minh bên nhận các phí khác",
  "completedAt; net borrower disbursement only": "Theo ngày hoàn tất; chỉ gồm tiền thực giải ngân cho người vay",
  "completedAt; investor payout distinct from borrower repayment": "Theo ngày hoàn tất; chi trả nhà đầu tư được tách riêng với thu nợ người vay",
  "current workflow issues by persisted workflow-start date; unknown start excluded; full backlog is in Action Center": "Vấn đề hiện tại theo ngày bắt đầu xử lý đã lưu; loại trừ mục chưa rõ thời điểm. Toàn bộ công việc tồn đọng nằm ở Trung tâm xử lý",
  "Current status; this export is not a historical balance snapshot. Provider-side reversals require upstream reconciliation.": "Trạng thái hiện tại; báo cáo xuất không phản ánh số dư lịch sử. Giao dịch đảo tại nguồn cần được đối soát với hệ thống nguồn.",
  "Confirmed local ledger statuses; provider-side reversals not reconciled into these records cannot be detected by analytics.": "Trạng thái đã ghi nhận tại hệ thống; báo cáo không thể phát hiện giao dịch đảo tại nguồn nếu chưa được đối soát vào các bản ghi này.",
  "Balances and operational queues are current snapshots, independent of the selected transaction period.": "Số dư và danh sách công việc phản ánh hiện tại, độc lập với khoảng thời gian giao dịch đã chọn.",
  "Early-settlement fees/compensation are separate from contractual interest and platform fees; payout recipients follow persisted allocations. Legacy fee and payment records lack currency; their existing settlement convention is VND.": "Phí và bù đắp tất toán sớm tách riêng với lãi hợp đồng và phí nền tảng; bên nhận chi trả theo phân bổ đã lưu. Bản ghi phí và thanh toán cũ chưa có tiền tệ; quy ước thanh toán hiện hành là VND.",
  "Gross disbursement unavailable: POSTED fee ledger is not an authoritative disbursement transaction source and may omit partial settlement. No authoritative disbursement event read model is persisted.": "Chưa xác minh giải ngân gộp: sổ phí đã ghi nhận không phải nguồn giải ngân chuẩn và có thể thiếu thanh toán một phần. Chưa lưu nguồn giao dịch giải ngân chuẩn để truy vấn.",
  "Conflicting successful amounts for a canonical event make monetary metrics/reports unavailable. Persisted REVERSED/REFUNDED evidence invalidates completed retries before period filtering.": "Số tiền thành công mâu thuẫn cho cùng giao dịch khiến chỉ tiêu và báo cáo tiền chưa khả dụng. Bằng chứng đảo giao dịch hoặc hoàn tiền làm mất hiệu lực các lần thử lại đã hoàn tất trước khi lọc theo kỳ.",
  "Platform-fee card covers origination POSTED ledger only; investor-request fees/refunds are distinct movement types and are not silently netted into this card. Provider fee-refund history is unavailable in the origination ledger schema.": "Chỉ tiêu phí nền tảng chỉ gồm phí khởi tạo đã ghi nhận; phí và hoàn tiền từ đề nghị nhà đầu tư là giao dịch riêng, không tự bù trừ vào chỉ tiêu này. Sổ phí khởi tạo chưa có lịch sử hoàn phí tại nguồn.",
  "Observed loan snapshots are not effective-date history. Funding/credit/risk versions without persisted history are unavailable.": "Thông tin khoản vay quan sát được không phải lịch sử hiệu lực chính sách. Chưa có dữ liệu phiên bản gọi vốn, tín dụng hoặc rủi ro nếu chưa lưu lịch sử.",
  "Configuration drift unavailable: no independent comparable core snapshot source.": "Chưa xác minh chênh lệch cấu hình: chưa có nguồn độc lập tương đương từ hệ thống lõi để so sánh.",
  "Local evidence only. No live balance or outstanding principal is inferred. Early settlement compensation is separate from interest.": "Chỉ có bằng chứng tại hệ thống; không suy luận số dư hay dư nợ hiện thời. Bù đắp tất toán sớm được tách riêng với tiền lãi.",
};
export function fieldLabel(field: string) { return fieldLabels[field] ?? "Thông tin bổ sung"; }
export function statusLabel(value: unknown, domain = "") {
  const code = String(value ?? "");
  if (!code) return "—";
  if (domain === "loans" || domain === "funding" || domain === "loan") return code === "DEFAULTED" ? "Nợ xấu" : code === "REPAID" ? "Đã tất toán" : loanStatusLabel(code);
  if (domain === "investments" && code === "ACTIVE") return "Đang đầu tư";
  return statuses[code] ?? "Chưa có nhãn trạng thái";
}
export function sourceLabel(value: string) { return sources[value] ?? fieldLabels[value] ?? "Nguồn dữ liệu đối soát"; }
export function displayText(value: unknown): string {
  if (value == null || value === "") return "—";
  if (typeof value === "boolean") return value ? "Có" : "Không";
  const text = String(value);
  if (/^[*\u2022•]+\d+$/.test(text)) {
    return text.replace(/^[*\u2022•]+/, (chars) => "0".repeat(chars.length));
  }
  const repayment = /^sum (\w+), type REPAYMENT COMPLETED; recipient of charges is not inferred$/.exec(text);
  if (repayment) return `Tổng ${fieldLabel(repayment[1]).toLowerCase()} từ các giao dịch thu nợ đã hoàn tất; loại trừ các giao dịch đã bị hoàn tiền`;
  const payout = /^sum (\w+), COMPLETED INVESTOR_RETURN; excludes unpaid allocations$/.exec(text);
  if (payout) return `Tổng ${fieldLabel(payout[1]).toLowerCase()} đã chi trả thực tế cho nhà đầu tư; loại trừ các phân bổ chưa thanh toán`;
  const missingSource = /^Metric source (\d+) unavailable$/.exec(text);
  if (missingSource) return `Nguồn chỉ tiêu ${missingSource[1]} chưa khả dụng`;
  if (sources[text]) return sources[text];
  if (statuses[text]) return statuses[text];
  if (/^\d{4}-\d{2}-\d{2}(T|$)/.test(text)) return formatDate(text);
  return text;
}
export function displayCell(field: string, value: unknown, domain = "", currency = "VND"): string {
  if (value == null || value === "") return "—";
  if (typeof value === "object") return Object.entries(value).map(([key, item]) => `${fieldLabel(key)}: ${displayCell(key, item, domain, currency)}`).join("; ");
  if (/(At|Date)$/.test(field) || field === "asOf") return formatDate(value);
  if (/status$/i.test(field) || ["type", "kind", "repaymentMode", "requirement"].includes(field)) return statusLabel(value, domain);
  if (field === "source" || field === "timeBasis") return sourceLabel(String(value));
  if (/amount|principal|interestReceived|netDisbursement|capitalContribution|balance/i.test(field)) return formatMoney(value, currency);
  return displayText(value);
}
