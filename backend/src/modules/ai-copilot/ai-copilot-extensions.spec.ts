import { collectChatStream } from '../ai-platform/adapters/chat-stream';
import { retrievePassages } from './ai-copilot-knowledge.service';
import { CopilotInsightsService } from './ai-copilot-insights.service';

function stream(chunks: unknown[]) {
  return new Response(
    chunks.map((c) => 'data: ' + JSON.stringify(c) + '\r\n\r\n').join(''),
  );
}
describe('Copilot reports and streaming', () => {
  it('uses the actual policy and no invented xác suất vỡ nợ or tỷ lệ trả nợ trên thu nhập for missing data', async () => {
    const collection = () => ({
      findOne: async () => ({ creditScore: 680, monthlyIncome: null }),
      countDocuments: async () => 3,
      aggregate: () => ({ toArray: async () => [{ _id: 'ACTIVE', count: 2 }] }),
    });
    const settings = {
      getLoanRiskPolicy: async () => ({
        autoApprovalEnabled: true,
        policyVersion: 'test-policy',
        autoApprovalThreshold: 0.1,
        maxAutoApprovalAmount: null,
        assistedReviewThreshold: null,
      }),
    };
    const insights = new CopilotInsightsService(
      { collection } as never,
      {} as never,
      settings as never,
      { estimateMonthlyPaymentVnd: () => 500 } as never,
    );
    const report = await insights.assessment(
      {
        id: 'a',
        borrowerId: 'b',
        amount: 1000,
        termMonths: 2,
        annualInterestRate: 0,
        applicationSignatureStatus: 'SIGNED',
      },
      { status: 'ACTIVE', ekycStatus: 'APPROVED' },
    );
    expect(report.source).toContain('test-policy');
    expect(report.rows).toContainEqual(['xác suất vỡ nợ (%)', null]);
    expect(report.rows).toContainEqual([
      'tỷ lệ trả nợ trên thu nhập khoản này (%)',
      null,
    ]);
    expect(report.rows).toContainEqual(['Chế độ theo chính sách', 'Thủ công']);
    expect(report.rows).toContainEqual(['Đang hiệu lực', 2]);
  });

  it('joins tool arguments before dispatch and preserves whitespace', async () => {
    const emit = jest.fn();
    const chunk = (delta: unknown, finish_reason?: string) => ({
      choices: [{ delta, finish_reason }],
    });
    const res = await collectChatStream(
      stream([
        chunk({ content: 'Đã ' }),
        chunk({
          tool_calls: [
            {
              index: 0,
              id: 'id',
              function: { name: 'get_loan_detail', arguments: '{"loan' },
            },
          ],
        }),
        chunk(
          {
            tool_calls: [
              { index: 0, function: { arguments: 'IdOrCode":"test"}' } },
            ],
          },
          'tool_calls',
        ),
      ]),
      'openai',
      emit,
    );
    expect(emit).toHaveBeenCalledWith('Đã ');
    expect(res).toMatchObject({
      choices: [
        {
          message: {
            tool_calls: [
              {
                id: 'id',
                function: {
                  name: 'get_loan_detail',
                  arguments: '{"loanIdOrCode":"test"}',
                },
              },
            ],
          },
        },
      ],
    });
    await expect(
      collectChatStream(stream([chunk({ content: 'draft' })]), 'openai', emit),
    ).rejects.toThrow();
  });
  it('retains Gemini signatures but never streams thought text', async () => {
    const emit = jest.fn(),
      parts = [
        { thought: true, text: 'hidden' },
        { text: 'Xin ' },
        { text: 'chào' },
        { thoughtSignature: 'abc', functionCall: { name: 'a', args: {} } },
      ];
    const res = await collectChatStream(
      stream([{ candidates: [{ content: { parts }, finishReason: 'STOP' }] }]),
      'gemini',
      emit,
    );
    expect(emit.mock.calls.flat().join('')).toEqual('Xin chào');
    expect(res).toMatchObject({ candidates: [{ content: { parts } }] });
  });
  it('retrieves Vietnamese document sections without diacritics, with version', () => {
    const doc = {
      title: 'PERA',
      section: 'Phí nền tảng',
      version: '2026',
      excerpt: 'Thông tin',
    };
    expect(retrievePassages('phi nen tang', [doc])).toEqual([doc]);
    expect(retrievePassages('không khớp', [doc])).toEqual([]);
  });
  it('uses confirmed cashflows and excludes refunds, refusing financial data without permission', async () => {
    const series = jest.fn(async () => [
      { date: '2026-01-01', value: '15000' },
    ]);
    const insights = new CopilotInsightsService(
      {} as never,
      { series } as never,
      {} as never,
      {} as never,
    );
    await expect(
      insights.report({ kind: 'repayment' }, false, true),
    ).rejects.toThrow();
    expect(series).not.toHaveBeenCalled();
    const result = await insights.report({ kind: 'repayment' }, true, false);
    expect(series).toHaveBeenCalledWith(
      'payments',
      {
        type: 'REPAYMENT',
        status: 'COMPLETED',
        repaymentRefunded: { $ne: true },
      },
      'completedAt',
      'amount',
      expect.anything(),
    );
    expect(result.rows).toEqual([['2026-01-01', '15000', '15000']]);
  });
  it('restricts the daily report to the permitted collections', async () => {
    const collection = jest.fn(() => ({
      countDocuments: async () => 3,
      aggregate: () => ({ toArray: async () => [{ count: 2 }] }),
    }));
    const insights = new CopilotInsightsService(
      { collection } as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const report = await insights.operations(false, true);
    expect(collection.mock.calls.flat()).toEqual([
      'ekyc_profiles',
      'ekyc_profiles',
    ]);
    expect(report.rows.map((r) => r[1])).toEqual([3, 2]);
  });
});
