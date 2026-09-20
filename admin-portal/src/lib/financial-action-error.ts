type ApiActionError = {
  code?: unknown;
  message?: unknown;
  status?: unknown;
};

function readError(error: unknown): ApiActionError {
  return typeof error === "object" && error !== null
    ? (error as ApiActionError)
    : {};
}

/** Keep staff financial-action failures understandable without exposing raw provider errors. */
export function financialActionErrorMessage(
  error: unknown,
  fallback: string,
): string {
  const details = readError(error);
  const code = typeof details.code === "string" ? details.code : "";
  const knownMessages: Record<string, string> = {
    BAD_REQUEST: "Yêu cầu không hợp lệ. Hãy kiểm tra lý do thao tác.",
    VALIDATION_ERROR: "Dữ liệu thao tác không hợp lệ. Hãy kiểm tra lý do.",
    LOAN_NOT_READY_FOR_DISBURSEMENT:
      "Khoản vay chưa đủ điều kiện để giải ngân.",
    LOAN_STATE_INVALID: "Trạng thái khoản vay không cho phép thao tác này.",
    LOAN_NOT_FUNDED: "Khoản vay chưa ở trạng thái đủ vốn.",
    CONTRACT_STATE_INVALID: "Hợp đồng khoản vay chưa ở trạng thái hợp lệ.",
    LOAN_NOT_PROVISIONED: "Khoản vay chưa được ghi nhận trên Core Banking.",
    FUNDING_INTEGRITY_FAILED: "Dữ liệu nguồn vốn chưa đối soát hợp lệ.",
    SAVINGS_ACCOUNT_NOT_FOUND: "Không tìm thấy tài khoản thanh toán.",
    SAVINGS_ACCOUNT_NOT_ACTIVE: "Tài khoản thanh toán chưa hoạt động.",
    INVESTMENT_STATE_INVALID: "Trạng thái khoản đầu tư không hợp lệ.",
    FINANCIAL_TRANSFER_PENDING_RECONCILIATION:
      "Giao dịch đang chờ đối soát. Vui lòng thử lại sau.",
    FINERACT_UNAVAILABLE: "Core Banking hiện không khả dụng.",
    FINANCIAL_TRANSFER_FAILED: "Không thể thực hiện chuyển tiền.",
  };
  return knownMessages[code] ?? fallback;
}
