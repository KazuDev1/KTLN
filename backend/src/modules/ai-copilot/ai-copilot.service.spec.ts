import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import type { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import type {
  AiGatewayExecuteToolLoopInput,
  AiGatewayService,
} from '@modules/ai-platform/ai-gateway.service';
import type { ContractService } from '@modules/contract/contract.service';
import type { Contract } from '@modules/contract/schemas/contract.schema';
import type { EkycService } from '@modules/ekyc/ekyc.service';
import type { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import type { LoanService } from '@modules/loan/loan.service';
import type { Loan } from '@modules/loan/schemas/loan.schema';
import type { AiAssistantSettingsService } from '@modules/system-settings/ai-assistant-settings.service';
import type { User } from '@modules/users/schemas/user.schema';
import type { Model } from 'mongoose';
import { AiAssistantChatService } from './ai-copilot-chat.service';
import { createCopilotTools } from './copilot-test.fixture';

function makeQuery<T>(data: T) {
  return {
    sort: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(data),
  };
}

describe('PERA AI Copilot (Chat Service + RBAC Tools + Confirmation Execution)', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
    jest.restoreAllMocks();
  });

  const adminUser: AuthenticatedUser = {
    actorType: 'STAFF',
    id: 'staff-admin-1',
    role: Role.ADMIN,
    roles: [Role.ADMIN],
    permissions: [
      Permission.FINANCIAL_DATA_READ,
      Permission.USER_READ,
      Permission.EKYC_DECIDE,
      Permission.LOAN_DECIDE,
      Permission.SYSTEM_CONFIG_MANAGE,
    ],
  };

  const employeeUser: AuthenticatedUser = {
    actorType: 'STAFF',
    id: 'staff-emp-1',
    role: Role.EMPLOYEE,
    roles: [Role.EMPLOYEE],
    permissions: [Permission.FINANCIAL_DATA_READ, Permission.USER_READ],
  };

  function buildToolsHarness(overrides?: {
    loans?: Record<string, unknown>[];
    ekycProfiles?: Record<string, unknown>[];
    contracts?: Record<string, unknown>[];
    users?: Record<string, unknown>[];
  }) {
    const loansData = overrides?.loans ?? [];
    const ekycData = overrides?.ekycProfiles ?? [];
    const contractData = overrides?.contracts ?? [];
    const usersData = overrides?.users ?? [];

    const loanModel = {
      countDocuments: jest.fn(async () => loansData.length),
      find: jest.fn(() => makeQuery(loansData)),
      findOne: jest.fn(() => makeQuery(loansData[0] ?? null)),
    } as unknown as Model<Loan>;
    const ekycFindOneMock = jest.fn(() => makeQuery(ekycData[0] ?? null));
    const ekycModel = {
      countDocuments: jest.fn(
        async (filter: { livenessResult?: boolean }) =>
          ekycData.filter((p) => !filter.livenessResult || p.livenessResult)
            .length,
      ),
      find: jest.fn((filter: { id?: { $in: string[] } }) => {
        let data = ekycData.filter(
          (item) => !filter.id || filter.id.$in.includes(String(item.id)),
        );
        const query = makeQuery(data);
        query.sort.mockImplementation((order: { submittedAt: number }) => {
          data.sort(
            (a, b) =>
              order.submittedAt *
              (Number(a.submittedAt) - Number(b.submittedAt)),
          );
          return query;
        });
        query.limit.mockImplementation((limit: number) => {
          data = data.slice(0, limit);
          return query;
        });
        query.exec.mockImplementation(async () => data);
        return query;
      }),
      findOne: ekycFindOneMock,
    } as unknown as Model<EkycProfile>;
    const contractModel = {
      find: jest.fn(() => makeQuery(contractData)),
    } as unknown as Model<Contract>;
    const userModel = {
      find: jest.fn(() => makeQuery(usersData)),
      findOne: jest.fn(() => makeQuery(usersData[0] ?? null)),
    } as unknown as Model<User>;
    const auditCreateMock = jest.fn().mockResolvedValue({ id: 'audit-1' });
    const auditModel = {
      create: auditCreateMock,
    } as unknown as Model<AuditLog>;

    const approveBatchMock = jest.fn().mockResolvedValue({
      approvedIds: ['loan-batch-1'],
      failedIds: [],
      skippedIds: [],
    });
    const approveLoanMock = jest
      .fn()
      .mockResolvedValue({ id: 'loan-1', status: 'FUNDING' });
    const rejectLoanMock = jest
      .fn()
      .mockResolvedValue({ id: 'loan-1', status: 'STOPPED' });

    const loanService = {
      previewAutoApprovalBatch: jest.fn().mockResolvedValue({
        policy: {
          policyVersion: 'pol-v1',
          autoApprovalThreshold: 0.15,
          maxAutoApprovalAmount: 50_000_000,
        },
        hasMore: false,
        loans: [
          {
            id: 'loan-batch-1',
            referenceCode: 'LN-101',
            amount: 20_000_000,
            probabilityOfDefault: 0.04,
          },
        ],
      }),
      approveBatchByPolicy: approveBatchMock,
      approveLoan: approveLoanMock,
      rejectLoan: rejectLoanMock,
    } as unknown as LoanService;

    const ekycDecideMock = jest
      .fn()
      .mockResolvedValue({ status: 'APPROVED', version: 2 });
    const ekycService = {
      decide: ekycDecideMock,
    } as unknown as EkycService;

    const contractService = {
      listForStaff: jest.fn().mockResolvedValue({
        total: contractData.length,
        items: contractData,
      }),
    } as unknown as ContractService;

    const pending = new Map<string, any>();
    const collection = {
      createIndex: async () => 'expiresAt_1',
      insertOne: async (item: any) => pending.set(item._id, item),
      findOne: async (key: any) => {
        const item = pending.get(key._id);
        return item?.actorUserId === key.actorUserId &&
          item.expiresAt > key.expiresAt.$gt
          ? item
          : null;
      },
      deleteOne: async (key: any) => {
        const item = pending.get(key._id);
        const allowed =
          item?.actorUserId === key.actorUserId &&
          (!key.expiresAt || item.expiresAt > key.expiresAt.$gt);
        return { deletedCount: allowed && pending.delete(key._id) ? 1 : 0 };
      },
    };
    const tools = createCopilotTools(
      loanModel,
      ekycModel,
      contractModel,
      userModel,
      auditModel,
      { db: { collection: () => collection } } as any,
      loanService,
      ekycService,
      contractService,
    );

    return {
      tools,
      ekycFindOneMock,
      auditCreateMock,
      approveBatchMock,
      approveLoanMock,
      ekycDecideMock,
    };
  }

  it('keeps legacy multi-turn normalization and 429 failover working when AiGateway is absent', async () => {
    const cooldownKeys = new Set<string>();
    const aiSettings = {
      getRuntimeConfig: jest.fn().mockResolvedValue({
        enabled: true,
        model: 'gemini-3.5-flash-lite',
        timeoutMs: 12000,
        temperature: 0.3,
        keys: [
          {
            id: 'k1',
            label: 'Key 1',
            apiKey: 'AQ.Ab8KeyOne11111',
            source: 'database',
          },
          {
            id: 'k2',
            label: 'Key 2',
            apiKey: 'AQ.Ab8KeyTwo22222',
            source: 'database',
          },
        ],
      }),
      getPublicSettings: jest.fn().mockResolvedValue({
        section: 'ai-assistant',
        value: {
          model: 'gemini-3.5-flash-lite',
          apiKeys: [{ enabled: true }, { enabled: true }],
          usageSummary: { totalTokens: 100, totalRequests: 2, todayTokens: 50 },
        },
      }),
      isInCooldown: jest.fn((id: string) => cooldownKeys.has(id)),
      recordFailure: jest.fn((id: string) => cooldownKeys.add(id)),
      recordSuccess: jest.fn(),
    } as unknown as AiAssistantSettingsService;

    const fetchMock = jest
      .spyOn(global, 'fetch')
      .mockResolvedValueOnce({
        ok: false,
        status: 429,
        text: () => Promise.resolve('quota'),
      } as unknown as Response)
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        json: () =>
          Promise.resolve({
            candidates: [
              {
                content: {
                  parts: [
                    {
                      text: 'Hệ thống đang hoạt động bình thường với 2 API key.',
                    },
                  ],
                },
              },
            ],
            usageMetadata: {
              promptTokenCount: 45,
              candidatesTokenCount: 18,
              totalTokenCount: 63,
            },
          }),
      } as unknown as Response);
    void fetchMock;

    const service = new AiAssistantChatService(aiSettings);
    const result = await service.chat(adminUser, {
      messages: [
        { role: 'assistant', text: 'Xin chào! Tôi có thể giúp gì?' },
        { role: 'user', text: 'Tình hình API key thế nào?' },
      ],
      pageContext: { pathname: '/settings', title: 'Cài đặt' },
    });

    expect(result).toMatchObject({
      ok: true,
      reply: 'Hệ thống đang hoạt động bình thường với 2 API key.',
      model: 'gemini-3.5-flash-lite',
      keyLabel: 'Key 2',
      usage: { promptTokens: 45, candidatesTokens: 18, totalTokens: 63 },
    });
  });

  it('runs RBAC filtering, redacts PII sent to external LLMs, and hydrates UI cards for staff', async () => {
    const futureExpiry = new Date(Date.now() + 86_400_000);
    const { tools } = buildToolsHarness({
      loans: [
        {
          id: 'loan-risk-1',
          referenceCode: 'LN-RISK-01',
          borrowerId: 'user-1',
          amount: { toString: () => '35000000' },
          termMonths: 12,
          status: 'APPLICATION',
          applicationStep: 'REVIEW',
          aiScoringStatus: 'COMPLETED',
          aiProbabilityOfDefault: 0.42,
          aiRiskLevel: 'HIGH',
          applicationSignatureStatus: 'SIGNED',
          decisionOutcome: 'PENDING',
        },
      ],
      ekycProfiles: [
        {
          id: 'ekyc-ready-1',
          fullName: 'NGUYỄN VĂN A',
          citizenIdMasked: '0790****1234',
          status: 'SUBMITTED',
          livenessResult: true,
          faceMatchScore: { toString: () => '94.5' },
          expiryDate: futureExpiry,
          reviewerId: null,
          version: 1,
        },
        {
          id: 'ekyc-low-2',
          fullName: 'TRẦN THỊ B',
          citizenIdMasked: '0790****9999',
          status: 'SUBMITTED',
          livenessResult: false,
          faceMatchScore: { toString: () => '61.0' },
          expiryDate: futureExpiry,
          reviewerId: null,
          version: 0,
        },
      ],
      users: [
        { id: 'user-1', fullName: 'NGUYỄN VĂN A', ekycStatus: 'APPROVED' },
      ],
    });

    // Employee does NOT see ADMIN-only batch auto-approval tools
    const empToolNames = tools
      .getAvailableToolsForUser(employeeUser)
      .map((t) => t.name);
    expect(empToolNames).toContain('get_high_risk_loans');
    expect(empToolNames).toContain('list_pending_ekyc');
    expect(empToolNames).not.toContain('preview_auto_approval_loans');
    expect(empToolNames).not.toContain('propose_approve_loan_batch');

    // Run tools via Copilot ChatService + mocked AiGateway tool loop
    let capturedLlmLoanResult: Record<string, unknown> = {};
    let capturedLlmEkycResult: Record<string, unknown> = {};
    const aiGateway = {
      executeToolLoop: jest.fn(async (input: AiGatewayExecuteToolLoopInput) => {
        capturedLlmLoanResult = (await input.executeTool({
          id: 'tc-1',
          name: 'get_high_risk_loans',
          args: { mode: 'risky' },
        })) as Record<string, unknown>;
        capturedLlmEkycResult = (await input.executeTool({
          id: 'tc-2',
          name: 'list_pending_ekyc',
          args: {},
        })) as Record<string, unknown>;
        return {
          ok: true,
          text: 'Có 1 hồ sơ rủi ro cao (LN-RISK-01) và 2 hồ sơ eKYC chờ duyệt.',
          providerCode: 'gemini',
          providerName: 'Google Gemini',
          modelId: 'gemini-3.5-flash-lite',
          latencyMs: 320,
          usage: {
            promptTokens: 80,
            completionTokens: 25,
            totalTokens: 105,
            available: true,
          },
          executedTools: ['get_high_risk_loans', 'list_pending_ekyc'],
          toolRounds: 1,
        };
      }),
    } as unknown as AiGatewayService;

    const service = new AiAssistantChatService(
      {} as AiAssistantSettingsService,
      undefined,
      aiGateway,
      undefined,
      tools,
    );

    const chatResult = await service.chat(adminUser, {
      messages: [
        { role: 'user', text: 'Kiểm tra hồ sơ rủi ro và eKYC chờ duyệt' },
      ],
    });

    // LLM outputs contain ZERO PII (no fullName, no citizenIdMasked)
    expect(JSON.stringify(capturedLlmLoanResult)).not.toContain('NGUYỄN VĂN A');
    expect(JSON.stringify(capturedLlmEkycResult)).not.toContain('NGUYỄN VĂN A');
    expect(JSON.stringify(capturedLlmEkycResult)).not.toContain('0790****1234');
    expect(capturedLlmEkycResult.readyCount).toBe(1);
    expect(capturedLlmEkycResult.manualCheckCount).toBe(1);

    // Server-built UI cards DO display names/links directly to staff
    expect(chatResult.cards).toHaveLength(3);
    expect(chatResult.cards![0]).toMatchObject({
      kind: 'loan',
      id: 'loan-risk-1',
      href: '/loan-applications/loan-risk-1',
    });
    expect(chatResult.cards![1]).toMatchObject({
      kind: 'ekyc',
      id: 'ekyc-ready-1',
      title: 'NGUYỄN VĂN A',
      href: '/ekyc-reviews/ekyc-ready-1',
    });
  });

  it('blocks READY_TO_APPROVE violations for manual eKYC profiles and enforces single-use + actor binding on execution', async () => {
    const futureExpiry = new Date(Date.now() + 86_400_000);
    const profiles = [
      {
        id: 'ekyc-ready-1',
        fullName: 'NGUYỄN VĂN A',
        citizenIdMasked: '0790****1234',
        status: 'SUBMITTED',
        livenessResult: true,
        faceMatchScore: { toString: () => '91.2' },
        expiryDate: futureExpiry,
        reviewerId: null,
        version: 3,
      },
      {
        id: 'ekyc-manual-2',
        fullName: 'LÊ VĂN C',
        citizenIdMasked: '0790****5678',
        status: 'SUBMITTED',
        livenessResult: false,
        faceMatchScore: { toString: () => '70.0' },
        expiryDate: futureExpiry,
        reviewerId: null,
        version: 1,
      },
    ];
    const {
      tools,
      ekycFindOneMock,
      auditCreateMock,
      approveBatchMock,
      ekycDecideMock,
    } = buildToolsHarness({
      ekycProfiles: profiles,
    });
    ekycFindOneMock.mockImplementation(() => makeQuery(profiles[0]));

    const ctx = tools.createExecutionContext(adminUser);
    const proposal = (await tools.executeToolCall(ctx, {
      id: 'tc-prop-ekyc',
      name: 'propose_ekyc_decision',
      args: { mode: 'ready_batch', action: 'APPROVE' },
    })) as Record<string, unknown>;

    expect(proposal.prepared).toBe(true);
    expect(proposal.readyIds).toEqual(['ekyc-ready-1']);
    expect((proposal.skippedNeedsManualCheck as unknown[]).length).toBe(1);
    expect(ctx.pendingActions).toHaveLength(1);

    const actionToken = ctx.pendingActions[0].actionToken;

    // Different staff user cannot execute someone else's confirmation token
    await expect(
      tools.executeConfirmedAction(employeeUser, actionToken),
    ).rejects.toThrow(AppException);

    // Owner executes once -> invokes real EkycService.decide + AuditLog
    const execRes = await tools.executeConfirmedAction(adminUser, actionToken);
    expect(execRes.ok).toBe(true);
    expect(execRes.succeededIds).toEqual(['ekyc-ready-1']);
    expect(ekycDecideMock).toHaveBeenCalledWith(
      'ekyc-ready-1',
      adminUser,
      expect.objectContaining({
        action: 'APPROVE',
        expectedVersion: 3,
      }),
    );
    const decidedDto = (ekycDecideMock.mock.calls[0] as unknown[])[2] as {
      reason: string;
    };
    expect(decidedDto.reason.length).toBeGreaterThanOrEqual(5);
    expect(auditCreateMock).toHaveBeenCalledWith(
      expect.objectContaining({
        action: 'AI_COPILOT_ACTION_EXECUTED',
        actorUserId: 'staff-admin-1',
      }),
    );

    // Replay attack / double-click blocked
    await expect(
      tools.executeConfirmedAction(adminUser, actionToken),
    ).rejects.toThrow(AppException);

    // Employee blocked from Admin batch auto-approval even if manually invoked
    const empCtx = tools.createExecutionContext(employeeUser);
    const forbiddenBatch = (await tools.executeToolCall(empCtx, {
      id: 'tc-batch-emp',
      name: 'propose_approve_loan_batch',
      args: {},
    })) as Record<string, unknown>;
    expect(forbiddenBatch.error).toBe(true);
    expect(approveBatchMock).not.toHaveBeenCalled();

    // Admin can preview and confirm policy auto-approval batch
    const batchProposal = (await tools.executeToolCall(ctx, {
      id: 'tc-batch-admin',
      name: 'propose_approve_loan_batch',
      args: {},
    })) as Record<string, unknown>;
    expect(batchProposal.prepared).toBe(true);
    const batchToken = ctx.pendingActions[1].actionToken;
    const batchExec = await tools.executeConfirmedAction(adminUser, batchToken);
    expect(batchExec.ok).toBe(true);
    expect(approveBatchMock).toHaveBeenCalledWith(
      ['loan-batch-1'],
      'pol-v1',
      'staff-admin-1',
    );
  });

  const candidates = () =>
    Array.from({ length: 40 }, (_, i) => ({
      id: 'profile-' + i,
      submittedAt: i,
      status: 'SUBMITTED',
      livenessResult: true,
      faceMatchScore: 97,
      expiryDate: new Date(Date.now() + 86400000),
      version: 2,
    }));
  it('pins a proposal to the exact displayed IDs and confirms only the selected subset', async () => {
    const { tools, ekycDecideMock } = buildToolsHarness({
      ekycProfiles: candidates(),
    });
    const ctx = tools.createExecutionContext(adminUser);
    const list = await tools.executeToolCall(ctx, {
      id: '1',
      name: 'list_pending_ekyc',
      args: { limit: 20 },
    });
    expect(list).toMatchObject({
      totalPending: 40,
      returnedCount: 20,
      hasMore: true,
    });
    const proposal = await tools.executeToolCall(ctx, {
      id: '2',
      name: 'propose_ekyc_decision',
      args: { mode: 'ready_batch', action: 'APPROVE' },
    });
    const action = ctx.pendingActions[0];
    expect(proposal).not.toHaveProperty('actionToken');
    expect(action.targets.map((t) => t.id)).toEqual(ctx.cards.map((c) => c.id));
    expect(action.targets[0].id).toBe('profile-39');
    for (const ids of [[], ['profile-1'], ['profile-21', 'profile-21']]) {
      await expect(
        tools.executeConfirmedAction(
          adminUser,
          action.actionToken,
          undefined,
          ids,
        ),
      ).rejects.toThrow();
    }
    expect(ekycDecideMock).not.toHaveBeenCalled();
    const result = await tools.executeConfirmedAction(
      adminUser,
      action.actionToken,
      undefined,
      ['profile-21'],
    );
    expect(result.succeededIds).toEqual(['profile-21']);
    expect(ekycDecideMock).toHaveBeenCalledTimes(1);
  });
  it('rejects missing/malformed decisions, invalid expiry and empty targets', async () => {
    const { tools } = buildToolsHarness({
      ekycProfiles: [null, 'bad', new Date(0)].map((expiryDate, i) => ({
        ...candidates()[i],
        expiryDate,
      })),
    });
    const ctx = tools.createExecutionContext(adminUser);
    for (const args of [
      { mode: 'ready_batch' },
      { action: 'bad' },
      { action: 'APPROVE', mode: 'ready_batch', profileIds: [] },
      { action: 'APPROVE', mode: 'ready_batch' },
    ]) {
      expect(
        await tools.executeToolCall(ctx, {
          id: '1',
          name: 'propose_ekyc_decision',
          args,
        }),
      ).toMatchObject({ prepared: false });
    }
    expect(
      await tools.executeToolCall(ctx, {
        id: '2',
        name: 'propose_loan_decision',
        args: { loanIdOrCode: 'loan-1' },
      }),
    ).toMatchObject({ prepared: false });
    expect(ctx.pendingActions).toHaveLength(0);
  });
  it('keeps lookups available without exposing decision tools to a reader', async () => {
    const { tools } = buildToolsHarness();
    const names = tools
      .getAvailableToolsForUser(employeeUser)
      .map((tool) => tool.name);
    expect(names).toEqual(
      expect.arrayContaining(['list_pending_ekyc', 'get_high_risk_loans']),
    );
    const ctx = tools.createExecutionContext(employeeUser);
    for (const name of ['propose_loan_decision', 'propose_ekyc_decision']) {
      expect(names).not.toContain(name);
      await expect(
        tools.executeToolCall(ctx, {
          id: name,
          name,
          args: { action: 'APPROVE' },
        }),
      ).resolves.toMatchObject({ error: true });
    }
    expect(ctx.pendingActions).toHaveLength(0);
  });

  it.each([Permission.EKYC_DECIDE, Permission.LOAN_DECIDE])(
    'checks current %s at confirmation before claiming the proposal',
    async (permission) => {
      const { tools, ekycDecideMock, approveLoanMock } = buildToolsHarness({
        ekycProfiles: candidates().slice(0, 1),
        loans: [
          {
            id: 'loan-1',
            amount: 1000000,
            termMonths: 6,
            status: 'APPLICATION',
            applicationStep: 'REVIEW',
            applicationSignatureStatus: 'SIGNED',
          },
        ],
      });
      const reviewer = {
        ...employeeUser,
        permissions: [...employeeUser.permissions, permission],
      };
      const ctx = tools.createExecutionContext(reviewer);
      const ekyc = permission === Permission.EKYC_DECIDE;
      await tools.executeToolCall(ctx, {
        id: 'decision',
        name: ekyc ? 'propose_ekyc_decision' : 'propose_loan_decision',
        args: ekyc
          ? { action: 'APPROVE', mode: 'ready_batch' }
          : { action: 'APPROVE', loanIdOrCode: 'loan-1' },
      });
      expect(ctx.pendingActions).toHaveLength(1);
      const token = ctx.pendingActions[0].actionToken;
      await expect(
        tools.executeConfirmedAction(employeeUser, token),
      ).rejects.toMatchObject({ code: 'AUTHORIZATION_FORBIDDEN' });
      expect(ekycDecideMock).not.toHaveBeenCalled();
      expect(approveLoanMock).not.toHaveBeenCalled();
      await expect(
        tools.executeConfirmedAction(reviewer, token),
      ).resolves.toMatchObject({ ok: true });
      expect(ekyc ? ekycDecideMock : approveLoanMock).toHaveBeenCalledTimes(1);
    },
  );

  it('permits only one confirmation when two clicks race', async () => {
    const { tools, ekycDecideMock } = buildToolsHarness({
      ekycProfiles: candidates().slice(0, 1),
    });
    const ctx = tools.createExecutionContext(adminUser);
    await tools.executeToolCall(ctx, {
      id: '1',
      name: 'propose_ekyc_decision',
      args: { action: 'APPROVE', mode: 'ready_batch' },
    });
    const token = ctx.pendingActions[0].actionToken;
    const confirm = () => tools.executeConfirmedAction(adminUser, token);
    const outcomes = await Promise.allSettled([confirm(), confirm()]);
    expect(outcomes.filter((x) => x.status === 'fulfilled')).toHaveLength(1);
    expect(ekycDecideMock).toHaveBeenCalledTimes(1);
  });

  it('invalidates cancelled actions and reports failures without replaying successes', async () => {
    const { tools, ekycDecideMock } = buildToolsHarness({
      ekycProfiles: candidates().slice(0, 2),
    });
    const ctx = tools.createExecutionContext(adminUser);
    const propose = () =>
      tools.executeToolCall(ctx, {
        id: '1',
        name: 'propose_ekyc_decision',
        args: { action: 'APPROVE', mode: 'ready_batch' },
      });
    await propose();
    const token = ctx.pendingActions[0].actionToken;
    expect((await tools.cancelAction(employeeUser, token)).cancelled).toBe(
      false,
    );
    expect((await tools.cancelAction(adminUser, token)).cancelled).toBe(true);
    await expect(
      tools.executeConfirmedAction(adminUser, token),
    ).rejects.toThrow();
    await propose();
    ekycDecideMock.mockRejectedValueOnce(new Error('version conflict'));
    const second = ctx.pendingActions[1].actionToken;
    expect(await tools.executeConfirmedAction(adminUser, second)).toMatchObject(
      {
        ok: false,
        succeededIds: ['profile-0'],
        failedItems: [{ id: 'profile-1' }],
      },
    );
    await expect(
      tools.executeConfirmedAction(adminUser, second),
    ).rejects.toThrow();
  });
});
