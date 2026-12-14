import { Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';
import { DEFAULT_LEGAL_LENDING_POLICY } from '@modules/system-settings/legal-lending-policy.service';
import type { PlatformFeePolicy } from '@modules/loan/platform-fee-policy';
import type { ChatCitation } from './ai-copilot.types';

const guide = (section: string, excerpt: string): ChatCitation => ({
  title: 'Hướng dẫn vận hành PERA',
  section,
  version: '1.0',
  excerpt,
});
const words = (s: string) =>
  new Set(
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/đ/g, 'd')
      .match(/[a-z0-9]{2,}/g)
      ?.filter(
        (w) =>
          ![
            'la',
            'va',
            'the',
            'nao',
            'cua',
            'cho',
            'toi',
            'gi',
            'co',
            'cac',
            'hay',
          ].includes(w),
      ),
  );

export function retrievePassages(query: string, docs: ChatCitation[]) {
  const keys = words(query);
  return docs
    .map((doc) => {
      const title = words(doc.section);
      const body = words(doc.title + ' ' + doc.excerpt);
      const score = [...keys].reduce(
        (s, w) => s + (title.has(w) ? 3 : body.has(w) ? 1 : 0),
        0,
      );
      return { doc, score };
    })
    .filter((d) => d.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, 4)
    .map((d) => d.doc);
}

@Injectable()
export class CopilotKnowledgeService {
  constructor(
    @InjectConnection() private readonly db: Connection,
    private readonly settings: SystemSettingsService,
  ) {}
  async search(
    query: string,
    finance: boolean,
    ekyc: boolean,
    config: boolean,
  ) {
    const docs: ChatCitation[] = [
      guide(
        'Xử lý sự cố xác nhận',
        'Thẻ có hiệu lực 5 phút và dùng một lần. Nếu mất kết nối, kiểm tra trạng thái từng hồ sơ trước khi tạo thẻ mới. Chỉ chọn các mục chưa hoàn tất.',
      ),
    ];
    if (ekyc)
      docs.push(
        guide(
          'Quy trình duyệt eKYC và giấy tờ',
          'Hồ sơ SUBMITTED cần liveness đạt, khớp mặt từ 85% đến 100%, có ngày hết hạn hợp lệ, giấy tờ còn hạn và không do người khác xử lý để được đề xuất duyệt nhanh. Mở Chi tiết để đối chiếu ảnh. Từ chối cần nêu lý do ít nhất 5 ký tự.',
        ),
      );
    if (finance) {
      docs.push(
        guide(
          'Hợp đồng và chữ ký SmartCA',
          'Kiểm tra trạng thái hợp đồng, phương thức ký và chứng thư. Người vay ký đơn vay trước bước duyệt. Không có thao tác duyệt hợp đồng riêng trong chat.',
        ),
        guide(
          'Xử lý sự cố giải ngân và đối soát Fineract',
          'Kiểm tra trạng thái cấp khoản vay, giải ngân, chi trả và yêu cầu đối soát trong chi tiết khoản vay. FUNDED chỉ cho biết đã đủ vốn. Khi chưa rõ kết quả giao dịch cần đối chiếu trước khi thử lại.',
        ),
        guide(
          'Thẩm định tín dụng và rủi ro',
          'xác suất vỡ nợ là xác suất vỡ nợ từ kết quả chấm điểm hoàn tất. Điểm tín dụng nội bộ và xác suất vỡ nợ là hai chỉ số riêng. tỷ lệ trả nợ trên thu nhập trên thẻ phân tích chỉ là tỷ lệ khoản trả ước tính mỗi tháng của đơn này trên thu nhập tháng.',
        ),
        {
          title: 'Giới hạn mô phỏng PERA',
          section: 'Lãi suất quá hạn',
          version: DEFAULT_LEGAL_LENDING_POLICY.version,
          excerpt:
            'Cấu hình mô phỏng nội bộ, không phải văn bản pháp luật. Hệ số tối đa trên gốc quá hạn ' +
            DEFAULT_LEGAL_LENDING_POLICY.overduePrincipalRateMultiplierMax +
            ', tỷ lệ năm tối đa cho lãi chậm trả trên lãi ' +
            DEFAULT_LEGAL_LENDING_POLICY.lateInterestOnInterestMaxRate * 100 +
            '%.',
        },
      );
      const policy = await this.settings.getLoanRiskPolicy();
      docs.push({
        title: 'Cấu hình loan-risk',
        section: 'Chính sách duyệt khoản vay tự động',
        version: policy.policyVersion,
        excerpt:
          'Tự động duyệt ' +
          (policy.autoApprovalEnabled ? 'bật' : 'tắt') +
          '. xác suất vỡ nợ phải thấp hơn ' +
          policy.autoApprovalThreshold * 100 +
          '%. Hạn mức VND ' +
          (policy.maxAutoApprovalAmount ?? 'không đặt') +
          '. Cần đơn đã ký, tài khoản hoạt động và eKYC đã duyệt.',
      });
      const fees = (await this.settings.getSection('platform-fee-policy'))
        .value as unknown as PlatformFeePolicy;
      docs.push({
        title: 'Cấu hình platform-fee-policy',
        section: 'Biểu phí nền tảng',
        version: String(fees.policyVersion),
        excerpt: fees.tiers
          .filter((t) => t.enabled)
          .map((t) =>
            [
              t.minLoanAmount + '–' + (t.maxLoanAmount ?? '∞') + ' đ',
              t.percentageRate * 100 + '% + ' + t.fixedAmount + ' đ',
              'sàn ' + (t.minFee ?? '—'),
              'trần ' + (t.maxFee ?? '—'),
            ].join(', '),
          )
          .join('\n'),
      });
    }
    // Optional, administratively reviewed passages. Never index arbitrary uploads or draft records.
    const approved = await this.db
      .collection('copilot_knowledge')
      .find(
        {
          status: 'PUBLISHED',
          approvedAt: { $type: 'date', $lte: new Date() },
          approvedBy: { $type: 'string', $ne: '' },
          $or: [{ expiresAt: null }, { expiresAt: { $gt: new Date() } }],
          permission: {
            $in: [
              'STAFF',
              ...(finance ? ['FINANCIAL_DATA_READ'] : []),
              ...(ekyc ? ['USER_READ'] : []),
              ...(config ? ['SYSTEM_CONFIG_MANAGE'] : []),
            ],
          },
        },
        {
          projection: { title: 1, section: 1, version: 1, excerpt: 1 },
          maxTimeMS: 3000,
        },
      )
      .sort({ approvedAt: -1 })
      .limit(300)
      .toArray();
    for (const d of approved)
      if (
        [d.title, d.section, d.version, d.excerpt].every(
          (v) => typeof v === 'string' && v.trim(),
        )
      )
        docs.push({
          title: d.title.slice(0, 140),
          section: d.section.slice(0, 140),
          version: d.version.slice(0, 80),
          excerpt: d.excerpt.slice(0, 2000),
        });
    return retrievePassages(query, docs);
  }
}
