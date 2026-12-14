import { REPORT_KINDS } from './ai-copilot-insights.service';
import { Permission } from '@common/constants/permission.constant';
import { canReview } from '@common/security/review-permissions';
import { Role } from '@common/constants/role.constant';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import type { AiToolDefinition } from '@modules/ai-platform/ai-platform.types';
export function buildToolCatalog(
  user: AuthenticatedUser,
  access: {
    hasStaffRole: (user: AuthenticatedUser, allowed: Role[]) => boolean;
    hasPermission: (user: AuthenticatedUser, perm: Permission) => boolean;
    knowledge: boolean;
    insights: boolean;
  },
): AiToolDefinition[] {
  const tools: AiToolDefinition[] = [];
  const isStaff = access.hasStaffRole(user, [Role.ADMIN, Role.EMPLOYEE]);
  if (!isStaff) return tools;

  if (access.hasPermission(user, Permission.FINANCIAL_DATA_READ)) {
    tools.push(
      {
        name: 'get_high_risk_loans',
        description:
          'Tra cứu danh sách hồ sơ vay theo mức độ rủi ro (xác suất vỡ nợ/HIGH/CRITICAL), khoản vay quá hạn OVERDUE hoặc hồ sơ đang chờ thẩm định REVIEW.',
        parameters: {
          type: 'object',
          properties: {
            mode: {
              type: 'string',
              description:
                'risky = rủi ro cao/quá hạn; pending_review = chờ duyệt; overdue = quá hạn.',
              enum: ['risky', 'pending_review', 'overdue'],
            },
            minPdPercent: {
              type: 'number',
              description: 'Ngưỡng xác suất vỡ nợ tối thiểu (%) ví dụ 25.',
            },
            search: {
              type: 'string',
              description: 'Từ khóa mã hồ sơ, ID hoặc tên người vay để lọc.',
            },
            limit: {
              type: 'number',
              description: 'Số bản ghi tối đa (1-15, mặc định 8).',
            },
          },
        },
      },
      {
        name: 'get_loan_detail',
        description:
          'Xem chi tiết chỉ số rủi ro, chữ ký đơn vay, trạng thái eKYC người vay và trạng thái hợp đồng SmartCA của một khoản vay.',
        parameters: {
          type: 'object',
          properties: {
            loanIdOrCode: {
              type: 'string',
              description: 'ID khoản vay, mã referenceCode hoặc bí danh HS-#1.',
            },
          },
          required: ['loanIdOrCode'],
        },
      },
      {
        name: 'list_contracts_status',
        description:
          'Tra cứu trạng thái hợp đồng SmartCA theo trạng thái hoặc theo mã khoản vay / mã hợp đồng.',
        parameters: {
          type: 'object',
          properties: {
            status: {
              type: 'string',
              description: 'Lọc theo trạng thái hợp đồng.',
              enum: ['PENDING', 'ACTIVE', 'COMPLETED', 'CANCELLED'],
            },
            search: {
              type: 'string',
              description: 'ID khoản vay, hợp đồng hoặc giao dịch ký.',
            },
            scope: { type: 'string', enum: ['APPLICATION', 'FUNDED'] },
            loanId: {
              type: 'string',
              description: 'Lọc đúng khoản vay đang mở.',
            },
            limit: {
              type: 'number',
              description: 'Số bản ghi tối đa (1-15, mặc định 8).',
            },
          },
        },
      },
    );
  }
  if (canReview(user, 'decideLoan')) {
    tools.push({
      name: 'propose_loan_decision',
      description:
        'Tạo thẻ xác nhận cho nhân sự duyệt hoặc từ chối MỘT hồ sơ vay đang chờ duyệt REVIEW. Chỉ tạo đề xuất để người dùng bấm xác nhận, không tự ghi DB.',
      parameters: {
        type: 'object',
        properties: {
          loanIdOrCode: {
            type: 'string',
            description: 'ID hoặc mã referenceCode của khoản vay.',
          },
          action: {
            type: 'string',
            enum: ['APPROVE', 'REJECT'],
            description: 'APPROVE = phê duyệt mở gọi vốn; REJECT = từ chối.',
          },
          reason: {
            type: 'string',
            description: 'Lý do (bắt buộc tối thiểu 5 ký tự nếu REJECT).',
          },
        },
        required: ['loanIdOrCode', 'action'],
      },
    });
  }

  if (access.hasPermission(user, Permission.USER_READ)) {
    tools.push({
      name: 'list_pending_ekyc',
      description:
        'Liệt kê các hồ sơ eKYC đang chờ duyệt (SUBMITTED), kèm chỉ số faceMatchScore, liveness và mức sẵn sàng READY_TO_APPROVE hay NEEDS_MANUAL_CHECK.',
      parameters: {
        type: 'object',
        properties: {
          profileId: {
            type: 'string',
            description: 'ID hồ sơ đang mở nếu chỉ kiểm tra một hồ sơ.',
          },
          onlyReady: {
            type: 'boolean',
            description:
              'True nếu chỉ lấy hồ sơ đạt chuẩn máy READY_TO_APPROVE.',
          },
          limit: {
            type: 'number',
            description: 'Số hồ sơ tối đa (1-20, mặc định 10).',
          },
        },
      },
    });
  }
  if (canReview(user, 'decideEkyc')) {
    tools.push({
      name: 'propose_ekyc_decision',
      description:
        'Tạo thẻ xác nhận duyệt hoặc từ chối hồ sơ eKYC. Khi APPROVE chỉ chấp nhận hồ sơ đạt chuẩn READY_TO_APPROVE; hồ sơ cần kiểm tra ảnh sẽ được gắn link mở màn hình đối chiếu.',
      parameters: {
        type: 'object',
        properties: {
          profileIds: {
            type: 'array',
            items: { type: 'string' },
            description: 'Danh sách eKYC profile ID cần xử lý.',
          },
          mode: {
            type: 'string',
            enum: ['ready_batch'],
            description:
              'Dùng "ready_batch" khi APPROVE toàn bộ hồ sơ eKYC đang chờ và đạt chuẩn máy.',
          },
          action: {
            type: 'string',
            enum: ['APPROVE', 'REJECT'],
            description: 'Hành động APPROVE hoặc REJECT.',
          },
          reason: {
            type: 'string',
            description: 'Lý do (bắt buộc tối thiểu 5 ký tự nếu REJECT).',
          },
        },
        required: ['action'],
      },
    });
  }

  if (
    access.hasStaffRole(user, [Role.ADMIN]) &&
    access.hasPermission(user, Permission.SYSTEM_CONFIG_MANAGE)
  ) {
    tools.push(
      {
        name: 'preview_auto_approval_loans',
        description:
          'Xem danh sách các hồ sơ vay đủ điều kiện tự động phê duyệt theo chính sách (xác suất vỡ nợ threshold & hạn mức) hiện hành.',
        parameters: {
          type: 'object',
          properties: {},
        },
      },
      {
        name: 'propose_approve_loan_batch',
        description:
          'Tạo thẻ xác nhận phê duyệt hàng loạt các hồ sơ vay đạt chuẩn policy tự động duyệt hiện hành.',
        parameters: {
          type: 'object',
          properties: {
            loanIds: {
              type: 'array',
              items: { type: 'string' },
              description:
                'Tùy chọn lọc theo danh sách ID khoản vay từ bước preview; bỏ trống để chọn toàn bộ lô đạt chuẩn.',
            },
          },
        },
      },
    );
  }

  if (access.knowledge)
    tools.push({
      name: 'search_handbook',
      description:
        'Tìm quy trình, hướng dẫn xử lý sự cố, căn cứ và phiên bản chính sách, biểu phí, tài liệu đã duyệt.',
      parameters: {
        type: 'object',
        properties: { query: { type: 'string' } },
        required: ['query'],
      },
    });
  const finance = access.hasPermission(user, Permission.FINANCIAL_DATA_READ);
  if (
    access.insights &&
    (finance || access.hasPermission(user, Permission.USER_READ))
  )
    tools.push({
      name: 'staff_report',
      description:
        'Báo cáo và biểu đồ. operations: cảnh báo hôm nay. risk: phân bổ rủi ro. disbursement: giải ngân. repayment: thu nợ. overdue: ghi nhận quá hạn theo tháng. portfolio: tổng hợp tài chính khách hàng theo userId và customerType. Ngày YYYY-MM-DD, tối đa 366 ngày, mặc định 6 tháng.',
      parameters: {
        type: 'object',
        properties: {
          kind: {
            type: 'string',
            enum: finance ? REPORT_KINDS : ['operations'],
          },
          from: { type: 'string' },
          to: { type: 'string' },
          bucket: { type: 'string', enum: ['day', 'week', 'month'] },
          userId: { type: 'string' },
          customerType: { type: 'string', enum: ['investor', 'borrower'] },
        },
        required: ['kind'],
      },
    });
  return tools;
}
