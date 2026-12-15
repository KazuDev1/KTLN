import { createHash } from 'crypto';
import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { BlockchainWorkflowOutbox } from './schemas/blockchain-workflow-outbox.schema';

export type LoanApplicationEvidenceInput = {
  loanId: string;
  borrowerRef: string;
  principalAmount: string;
  currency: string;
  termMonths: number;
  applicationHash: string;
  submittedAt: Date | string;
};

export type LoanApplicationEvidence = {
  applicationHash: string;
  borrowerRef: string;
  currency: string;
  docType: 'loanApplicationEvidence';
  eventType: 'LOAN_APPLICATION_SUBMITTED';
  loanId: string;
  principalAmount: string;
  recordedAt: string;
  submittedAt: string;
  termMonths: number;
  txId: string;
};

export type LoanApplicationEvidenceResult = {
  status: 'CONFIRMED' | 'SKIPPED';
  eventId: string;
  transactionId?: string;
  blockNumber?: string;
  recordedAt?: string;
  idempotentReplay?: boolean;
};

export type WorkflowAggregateType = 'LOAN' | 'INVESTMENT';
export type WorkflowActorRole = 'BORROWER' | 'INVESTOR' | 'ADMIN' | 'SYSTEM';

export const WORKFLOW_EVENT_POLICY: Readonly<
  Record<string, { allowSelfSubject: boolean; description: string }>
> = {
  LOAN_DRAFT_CREATED: {
    allowSelfSubject: true,
    description: 'Borrower creates a draft loan application',
  },
  LOAN_APPLICATION_SUBMITTED: {
    allowSelfSubject: true,
    description: 'Borrower submits loan application evidence',
  },
  LOAN_DOCUMENT_UPLOADED: {
    allowSelfSubject: true,
    description: 'Borrower uploads loan purpose document',
  },
  LOAN_DOCUMENT_REMOVED: {
    allowSelfSubject: true,
    description: 'Borrower removes loan purpose document',
  },
  LOAN_STATUS_CHANGED: {
    allowSelfSubject: false,
    description:
      'Staff/system changes loan lifecycle status (subject=borrower)',
  },
  LOAN_DISBURSED: {
    allowSelfSubject: false,
    description: 'Staff/system disburses funded loan (subject=borrower)',
  },
  LOAN_REPAYMENT_RECORDED: {
    allowSelfSubject: true,
    description: 'Borrower repayment confirmed',
  },
  INVESTMENT_COMMITTED: {
    allowSelfSubject: false,
    description: 'Investor funds a loan offer (subject=borrower)',
  },
  INVESTOR_REPAYMENT_ALLOCATED: {
    allowSelfSubject: false,
    description: 'Investor receives repayment share (subject=borrower)',
  },
  CONTRACT_SIGNED: {
    allowSelfSubject: true,
    description: 'Borrower or investor signs contract PDF',
  },
};

const FABRIC_COMPATIBLE_LOAN_STATUS: Record<string, string> = {
  APPLICATION: 'SUBMITTED',
  STOPPED: 'CANCELLED',
};

function normalizeWorkflowDetails(
  eventType: string,
  rawDetails: Record<string, string | number | boolean>,
): Record<string, string> {
  const normalized = Object.fromEntries(
    Object.entries(rawDetails).map(([key, value]) => [key, String(value)]),
  );
  if (String(eventType).trim().toUpperCase() !== 'LOAN_STATUS_CHANGED') {
    return normalized;
  }
  for (const key of ['fromStatus', 'toStatus'] as const) {
    const rawStatus = normalized[key];
    if (!rawStatus) continue;
    const upper = rawStatus.trim().toUpperCase();
    normalized[key] = FABRIC_COMPATIBLE_LOAN_STATUS[upper] ?? upper;
  }
  return normalized;
}

export function resolveWorkflowSubjectId(input: {
  eventType: string;
  actorRole: WorkflowActorRole;
  actorId: string;
  subjectId?: string;
}): string {
  const eventType = String(input.eventType ?? '')
    .trim()
    .toUpperCase();
  const policy = WORKFLOW_EVENT_POLICY[eventType];
  if (!policy) {
    throw new Error(`WORKFLOW_EVENT_TYPE_UNSUPPORTED:${eventType}`);
  }
  const actorId = String(input.actorId ?? '').trim();
  if (!actorId) {
    throw new Error('WORKFLOW_ACTOR_REQUIRED');
  }
  const subjectId = String(input.subjectId ?? '').trim();
  if (input.actorRole === 'ADMIN' || input.actorRole === 'SYSTEM') {
    if (!subjectId || subjectId === actorId) {
      throw new Error('WORKFLOW_SUBJECT_REQUIRED');
    }
    return subjectId;
  }
  if (!policy.allowSelfSubject) {
    if (!subjectId) {
      throw new Error('WORKFLOW_SUBJECT_REQUIRED');
    }
    return subjectId;
  }
  return subjectId || actorId;
}

export type WorkflowEventInput = {
  aggregateType: WorkflowAggregateType;
  aggregateId: string;
  eventType: string;
  actorRole: WorkflowActorRole;
  actorId: string;
  subjectId?: string;
  idempotencyKey: string;
  details: Record<string, string | number>;
  occurredAt?: Date | string;
};
export type WorkflowEvent = {
  aggregateId: string;
  aggregateType: WorkflowAggregateType;
  actorRef: string;
  actorRole: WorkflowActorRole;
  subjectRef: string | null;
  details: Record<string, string>;
  detailsHash: string;
  docType: 'workflowEvent';
  eventId: string;
  eventType: string;
  occurredAt: string;
  recordedAt: string;
  txId: string;
};
export type PaginatedWorkflowEvents = {
  items: WorkflowEvent[];
  nextBookmark: string;
  pageSize: number;
  fetchedCount: number;
  hasMore: boolean;
};
export type WorkflowDeliverySummary = {
  pending: number;
  retrying: number;
  failed: number;
  confirmed: number;
};
export type WorkflowEventResult = {
  status: 'CONFIRMED' | 'SKIPPED' | 'RETRYING' | 'FAILED';
  eventId: string;
  transactionId?: string;
  blockNumber?: string;
  recordedAt?: string;
  errorCode?: string;
};

export class BlockchainEvidenceIntegrityError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'BlockchainEvidenceIntegrityError';
  }
}

export class BlockchainGatewayAuthorizationError extends Error {
  constructor(status: 401 | 403) {
    super(
      `BLOCKCHAIN_GATEWAY_${status}:${status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN'}`,
    );
    this.name = 'BlockchainGatewayAuthorizationError';
  }
}

/** Stable, recursive JSON representation independent of JavaScript key order. */
export function canonicalSerialize(value: unknown): string {
  if (value === null) return 'null';
  if (typeof value === 'string' || typeof value === 'boolean') {
    return JSON.stringify(value);
  }
  if (typeof value === 'number') {
    if (!Number.isFinite(value)) {
      throw new TypeError('Canonical serialization requires finite numbers');
    }
    return JSON.stringify(value);
  }
  if (value instanceof Date) {
    if (Number.isNaN(value.getTime())) {
      throw new TypeError('Canonical serialization requires valid dates');
    }
    return JSON.stringify(value.toISOString());
  }
  if (Array.isArray(value)) {
    return `[${value.map(canonicalSerialize).join(',')}]`;
  }
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    return `{${Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonicalSerialize(record[key])}`)
      .join(',')}}`;
  }
  throw new TypeError(`Unsupported canonical value type: ${typeof value}`);
}

export function sha256Canonical(value: unknown): string {
  return createHash('sha256').update(canonicalSerialize(value)).digest('hex');
}

export type BlockchainOperation =
  | 'LOAN_APPLICATION_SUBMITTED'
  | 'CREATE_LOAN'
  | 'APPROVE_LOAN'
  | 'LOAN_CONTRACT_HASH'
  | 'REPAYMENT'
  | 'SETTLEMENT'
  | 'INVESTMENT'
  | 'INVESTMENT_CONTRACT'
  | 'FUNDING'
  | 'PROFIT_DISTRIBUTION';

// Application boundary for the Fabric Gateway. Domain services depend on this
// boundary; Fabric SDK credentials stay entirely in the existing gateway.
@Injectable()
export class BlockchainService {
  private readonly logger = new Logger(BlockchainService.name);
  private explorerHealth?: {
    expires: number;
    connection: string;
    observedAt: string;
  };

  constructor(
    @Optional()
    @InjectModel(BlockchainWorkflowOutbox.name)
    private readonly outbox?: Model<BlockchainWorkflowOutbox>,
  ) {}

  async explorerOverview() {
    let connection = 'DISABLED';
    if (this.enabled) {
      if (this.explorerHealth && this.explorerHealth.expires > Date.now()) {
        connection = this.explorerHealth.connection;
      } else {
        try {
          const result: unknown = await this.gatewayRequest('/health');
          connection =
            result &&
            typeof result === 'object' &&
            'status' in result &&
            result.status === 'ok'
              ? 'GATEWAY_REACHABLE'
              : 'UNAVAILABLE';
        } catch {
          connection = 'UNAVAILABLE';
        }
        this.explorerHealth = {
          expires: Date.now() + 15_000,
          connection,
          observedAt: new Date().toISOString(),
        };
      }
    }
    return {
      technology: 'Hyperledger Fabric',
      networkName: null,
      channel: null,
      chaincode: null,
      transactionCount: null,
      ledgerHeight: null,
      connection,
      ledgerConnection: 'NOT_CHECKED',
      observedAt: this.enabled
        ? this.explorerHealth?.observedAt
        : new Date().toISOString(),
    };
  }

  private readonly gatewayUrl = (
    process.env.BLOCKCHAIN_GATEWAY_URL ?? ''
  ).replace(/\/+$/, '');
  private readonly enabled =
    process.env.BLOCKCHAIN_ENABLED === 'true' && this.gatewayUrl.length > 0;
  isEnabled(): boolean {
    return this.enabled;
  }
  private readonly gatewayAuthToken =
    process.env.BLOCKCHAIN_GATEWAY_AUTH_TOKEN ?? '';
  private readonly timeoutMs = Math.max(
    1000,
    Number(process.env.BLOCKCHAIN_REQUEST_TIMEOUT_MS ?? 10_000),
  );

  assertTransactionId(transactionId: string): string {
    if (!/^[A-Fa-f0-9]{32,128}$/.test(transactionId)) {
      throw new AppException(ErrorCode.INVALID_ID, {
        message: 'Invalid Hyperledger Fabric transaction ID',
      });
    }
    return transactionId;
  }

  private assertEvidenceMatches(
    evidence: LoanApplicationEvidence,
    input: LoanApplicationEvidenceInput,
  ) {
    const expectedSubmittedAt = new Date(input.submittedAt).toISOString();
    const matches =
      evidence.docType === 'loanApplicationEvidence' &&
      evidence.eventType === 'LOAN_APPLICATION_SUBMITTED' &&
      evidence.loanId === input.loanId &&
      evidence.borrowerRef === input.borrowerRef &&
      evidence.principalAmount === input.principalAmount &&
      evidence.currency === input.currency &&
      evidence.termMonths === input.termMonths &&
      evidence.applicationHash === input.applicationHash &&
      evidence.submittedAt === expectedSubmittedAt;
    if (!matches) {
      throw new BlockchainEvidenceIntegrityError(
        'BLOCKCHAIN_EVIDENCE_INTEGRITY_CONFLICT',
      );
    }
    this.assertTransactionId(evidence.txId);
  }

  private assertGatewayAuthConfigured() {
    if (this.gatewayAuthToken.length < 32 || /\s/.test(this.gatewayAuthToken)) {
      throw new Error('BLOCKCHAIN_GATEWAY_AUTH_NOT_CONFIGURED');
    }
  }

  private async gatewayRequest(path: string, init?: RequestInit): Promise<any> {
    this.assertGatewayAuthConfigured();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const headers = new Headers(init?.headers);
      headers.set('authorization', `Bearer ${this.gatewayAuthToken}`);
      const response = await fetch(`${this.gatewayUrl}${path}`, {
        ...init,
        headers,
        redirect: 'error',
        signal: controller.signal,
      });
      if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
          throw new BlockchainGatewayAuthorizationError(response.status);
        }
        throw new Error(`BLOCKCHAIN_GATEWAY_${response.status}:REQUEST_FAILED`);
      }
      return await response.json().catch(() => ({}));
    } finally {
      clearTimeout(timer);
    }
  }

  /** Queries the deterministic evidence key via the existing Fabric Gateway. */
  async getLoanApplicationEvidence(
    loanId: string,
  ): Promise<LoanApplicationEvidence | null> {
    if (!this.enabled) return null;
    this.assertGatewayAuthConfigured();
    const body = await this.gatewayRequest(
      `/api/v1/loan/${encodeURIComponent(loanId)}/application-submitted`,
    );
    return body ? (body as LoanApplicationEvidence) : null;
  }

  /** Append one privacy-safe timeline event with durable outbox & commit verification. */
  async recordWorkflowEvent(
    input: WorkflowEventInput,
  ): Promise<WorkflowEventResult> {
    const resolvedSubjectId = resolveWorkflowSubjectId(input);
    const eventType = String(input.eventType).trim().toUpperCase();
    const eventId = sha256Canonical({
      aggregateId: input.aggregateId,
      aggregateType: input.aggregateType,
      eventType,
      idempotencyKey: input.idempotencyKey,
    });
    if (!this.enabled) return { status: 'SKIPPED', eventId };

    const details = normalizeWorkflowDetails(eventType, input.details);
    const occurredAt = new Date(input.occurredAt ?? new Date()).toISOString();

    if (this.outbox) {
      await this.outbox
        .updateOne(
          { eventId },
          {
            $setOnInsert: {
              eventId,
              aggregateType: input.aggregateType,
              aggregateId: input.aggregateId,
              eventType,
              actorRole: input.actorRole,
              actorId: input.actorId,
              subjectId: resolvedSubjectId,
              idempotencyKey: input.idempotencyKey,
              details,
              occurredAt,
              status: 'PENDING',
              attempts: 0,
              maxAttempts: 8,
              nextAttemptAt: new Date(),
              lastErrorCode: null,
              transactionId: null,
              blockNumber: null,
              recordedAt: null,
              confirmedAt: null,
            },
          },
          { upsert: true },
        )
        .exec();
    }

    return this.attemptOutboxDelivery({
      eventId,
      aggregateType: input.aggregateType,
      aggregateId: input.aggregateId,
      eventType,
      actorRole: input.actorRole,
      actorId: input.actorId,
      subjectId: resolvedSubjectId,
      details,
      occurredAt,
      attempts: 0,
      maxAttempts: 8,
    });
  }

  private async attemptOutboxDelivery(entry: {
    eventId: string;
    aggregateType: WorkflowAggregateType;
    aggregateId: string;
    eventType: string;
    actorRole: WorkflowActorRole;
    actorId: string;
    subjectId: string;
    details: Record<string, string>;
    occurredAt: string;
    attempts: number;
    maxAttempts: number;
  }): Promise<WorkflowEventResult> {
    const normalizedDetails = normalizeWorkflowDetails(
      entry.eventType,
      entry.details,
    );
    const detailsJson = canonicalSerialize(normalizedDetails);
    const actorRef = createHash('sha256')
      .update(`actor:${entry.actorId}`)
      .digest('hex');
    const subjectRef = createHash('sha256')
      .update(`actor:${entry.subjectId}`)
      .digest('hex');
    const detailsHash = createHash('sha256').update(detailsJson).digest('hex');

    try {
      const result = await this.gatewayRequest('/api/v1/workflow-events', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          eventId: entry.eventId,
          aggregateType: entry.aggregateType,
          aggregateId: entry.aggregateId,
          eventType: entry.eventType,
          actorRole: entry.actorRole,
          actorRef,
          subjectRef,
          detailsHash,
          detailsJson,
          occurredAt: entry.occurredAt,
        }),
      });
      const transactionId =
        typeof result?.transactionId === 'string' ? result.transactionId : '';
      const blockNumber =
        result?.blockNumber == null ? undefined : String(result.blockNumber);
      if (!transactionId || blockNumber === undefined) {
        throw new Error('BLOCKCHAIN_UNCONFIRMED_COMMIT');
      }
      this.assertTransactionId(transactionId);
      const recordedAt =
        typeof result?.result?.recordedAt === 'string'
          ? result.result.recordedAt
          : undefined;
      if (this.outbox) {
        await this.outbox
          .updateOne(
            { eventId: entry.eventId },
            {
              $set: {
                status: 'CONFIRMED',
                attempts: entry.attempts + 1,
                nextAttemptAt: null,
                lastErrorCode: null,
                transactionId,
                blockNumber,
                recordedAt: recordedAt ?? null,
                confirmedAt: new Date(),
              },
            },
          )
          .exec();
      }
      return {
        status: 'CONFIRMED',
        eventId: entry.eventId,
        transactionId,
        blockNumber,
        recordedAt,
      };
    } catch (error: unknown) {
      const errorCode = this.classifyWorkflowErrorCode(error);
      const nonRetryable = this.isNonRetryableWorkflowError(errorCode);

      if (!nonRetryable) {
        // Reconcile if Fabric committed while the HTTP response timed out or dropped.
        const recovered = await this.reconcileCommittedEvent(
          entry.aggregateType,
          entry.aggregateId,
          entry.eventId,
        );
        if (recovered) {
          if (this.outbox) {
            await this.outbox
              .updateOne(
                { eventId: entry.eventId },
                {
                  $set: {
                    status: 'CONFIRMED',
                    attempts: entry.attempts + 1,
                    nextAttemptAt: null,
                    lastErrorCode: null,
                    transactionId: recovered.txId,
                    recordedAt: recovered.recordedAt,
                    confirmedAt: new Date(),
                  },
                },
              )
              .exec();
          }
          return {
            status: 'CONFIRMED',
            eventId: entry.eventId,
            transactionId: recovered.txId,
            recordedAt: recovered.recordedAt,
          };
        }
      }

      const nextAttempts = entry.attempts + 1;
      const exhausted = nonRetryable || nextAttempts >= entry.maxAttempts;
      if (this.outbox) {
        const delayMs = Math.min(
          300_000,
          5_000 * 2 ** Math.max(0, nextAttempts - 1),
        );
        await this.outbox
          .updateOne(
            { eventId: entry.eventId },
            {
              $set: {
                status: exhausted ? 'FAILED' : 'RETRYING',
                attempts: nextAttempts,
                nextAttemptAt: exhausted
                  ? null
                  : new Date(Date.now() + delayMs),
                lastErrorCode: errorCode,
              },
            },
          )
          .exec();
        this.logger.warn(
          `Workflow event ${entry.eventId} delivery ${exhausted ? 'FAILED' : 'RETRYING'} (${errorCode})`,
        );
        return {
          status: exhausted ? 'FAILED' : 'RETRYING',
          eventId: entry.eventId,
          errorCode,
        };
      }
      throw error;
    }
  }

  private async reconcileCommittedEvent(
    aggregateType: WorkflowAggregateType,
    aggregateId: string,
    eventId: string,
  ): Promise<WorkflowEvent | null> {
    try {
      const events = await this.getWorkflowEvents(aggregateType, aggregateId);
      return (
        events.find((item) => item.eventId === eventId && Boolean(item.txId)) ??
        null
      );
    } catch {
      return null;
    }
  }

  private classifyWorkflowErrorCode(error: unknown): string {
    if (error instanceof BlockchainGatewayAuthorizationError) {
      return error.message.split(':', 1)[0];
    }
    if (error instanceof Error) {
      if (error.name === 'AbortError') return 'BLOCKCHAIN_TIMEOUT';
      const match = /^([A-Z0-9_]+)(?::|$)/.exec(error.message);
      if (match) return match[1];
    }
    return 'BLOCKCHAIN_GATEWAY_UNAVAILABLE';
  }

  private isNonRetryableWorkflowError(errorCode: string): boolean {
    return (
      errorCode === 'BLOCKCHAIN_GATEWAY_400' ||
      errorCode === 'BLOCKCHAIN_GATEWAY_415' ||
      errorCode === 'BLOCKCHAIN_GATEWAY_422' ||
      errorCode === 'WORKFLOW_SUBJECT_REQUIRED' ||
      errorCode === 'WORKFLOW_ACTOR_REQUIRED' ||
      errorCode === 'WORKFLOW_EVENT_TYPE_UNSUPPORTED'
    );
  }

  async processPendingOutboxBatch(limit = 20): Promise<number> {
    if (!this.enabled || !this.outbox) return 0;
    const now = new Date();
    let processed = 0;
    for (let i = 0; i < limit; i++) {
      const claimed = await this.outbox
        .findOneAndUpdate(
          {
            status: { $in: ['PENDING', 'RETRYING'] },
            $or: [{ nextAttemptAt: null }, { nextAttemptAt: { $lte: now } }],
          },
          { $set: { status: 'PROCESSING' } },
          { sort: { nextAttemptAt: 1, createdAt: 1 }, returnDocument: 'after' },
        )
        .lean()
        .exec();
      if (!claimed) break;
      processed += 1;
      await this.attemptOutboxDelivery({
        eventId: claimed.eventId,
        aggregateType: claimed.aggregateType,
        aggregateId: claimed.aggregateId,
        eventType: claimed.eventType,
        actorRole: claimed.actorRole,
        actorId: claimed.actorId,
        subjectId: claimed.subjectId,
        details: claimed.details ?? {},
        occurredAt: claimed.occurredAt,
        attempts: claimed.attempts ?? 0,
        maxAttempts: claimed.maxAttempts ?? 8,
      });
    }
    return processed;
  }

  async getOutboxSummaryForCustomer(
    customerId: string,
    role: 'BORROWER' | 'INVESTOR',
  ): Promise<WorkflowDeliverySummary> {
    const empty: WorkflowDeliverySummary = {
      pending: 0,
      retrying: 0,
      failed: 0,
      confirmed: 0,
    };
    if (!this.outbox) return empty;
    const match =
      role === 'BORROWER'
        ? { subjectId: customerId }
        : { actorId: customerId, actorRole: 'INVESTOR' };
    const rows = await this.outbox
      .aggregate<{ _id: string; count: number }>([
        { $match: match },
        { $group: { _id: '$status', count: { $sum: 1 } } },
      ])
      .exec();
    for (const row of rows) {
      if (row._id === 'PENDING' || row._id === 'PROCESSING')
        empty.pending += row.count;
      else if (row._id === 'RETRYING') empty.retrying += row.count;
      else if (row._id === 'FAILED') empty.failed += row.count;
      else if (row._id === 'CONFIRMED') empty.confirmed += row.count;
    }
    return empty;
  }

  private normalizePaginatedResponse(
    body: unknown,
    requestedPageSize: number,
  ): PaginatedWorkflowEvents {
    if (Array.isArray(body)) {
      return {
        items: body as WorkflowEvent[],
        nextBookmark: '',
        pageSize: requestedPageSize,
        fetchedCount: body.length,
        hasMore: false,
      };
    }
    const page = (
      body && typeof body === 'object' ? body : {}
    ) as Partial<PaginatedWorkflowEvents>;
    const items = Array.isArray(page.items) ? page.items : [];
    const nextBookmark =
      typeof page.nextBookmark === 'string' ? page.nextBookmark : '';
    return {
      items,
      nextBookmark,
      pageSize:
        typeof page.pageSize === 'number' ? page.pageSize : requestedPageSize,
      fetchedCount: items.length,
      hasMore: Boolean(page.hasMore && nextBookmark),
    };
  }

  private buildPaginationQuery(pageSize = 25, bookmark = '') {
    const safeSize = Math.min(
      100,
      Math.max(1, Math.trunc(Number(pageSize) || 25)),
    );
    const params = new URLSearchParams({ pageSize: String(safeSize) });
    if (bookmark) params.set('bookmark', bookmark);
    return { safeSize, query: params.toString() };
  }

  private async fetchPaginatedWithLegacyFallback(
    paginatedPath: string,
    safeSize: number,
    legacyFn: () => Promise<WorkflowEvent[]>,
  ): Promise<PaginatedWorkflowEvents> {
    if (!this.enabled) {
      return {
        items: [],
        nextBookmark: '',
        pageSize: safeSize,
        fetchedCount: 0,
        hasMore: false,
      };
    }
    try {
      const body = await this.gatewayRequest(paginatedPath);
      return this.normalizePaginatedResponse(body, safeSize);
    } catch (error: unknown) {
      // Live chaincode 1.2 lacks *Paginated methods and fails upstream with 502 until 1.3 is committed.
      if (
        error instanceof Error &&
        error.message.startsWith('BLOCKCHAIN_GATEWAY_502')
      ) {
        return this.normalizePaginatedResponse(await legacyFn(), safeSize);
      }
      throw error;
    }
  }

  async getWorkflowEvents(
    aggregateType: WorkflowAggregateType,
    aggregateId: string,
  ): Promise<WorkflowEvent[]> {
    if (!this.enabled) return [];
    const events = await this.gatewayRequest(
      `/api/v1/workflow-events/${aggregateType}/${encodeURIComponent(aggregateId)}`,
    );
    return Array.isArray(events) ? (events as WorkflowEvent[]) : [];
  }

  async getWorkflowEventsPaginated(
    aggregateType: WorkflowAggregateType,
    aggregateId: string,
    pageSize = 25,
    bookmark = '',
  ): Promise<PaginatedWorkflowEvents> {
    const { safeSize, query } = this.buildPaginationQuery(pageSize, bookmark);
    return this.fetchPaginatedWithLegacyFallback(
      `/api/v1/workflow-events/${aggregateType}/${encodeURIComponent(aggregateId)}?${query}`,
      safeSize,
      () => this.getWorkflowEvents(aggregateType, aggregateId),
    );
  }

  async getWorkflowEventsByActor(actorId: string): Promise<WorkflowEvent[]> {
    if (!this.enabled) return [];
    const actorRef = createHash('sha256')
      .update(`actor:${actorId}`)
      .digest('hex');
    const events = await this.gatewayRequest(
      `/api/v1/workflow-events/actor/${actorRef}`,
    );
    return Array.isArray(events) ? (events as WorkflowEvent[]) : [];
  }

  async getWorkflowEventsByActorPaginated(
    actorId: string,
    pageSize = 25,
    bookmark = '',
  ): Promise<PaginatedWorkflowEvents> {
    const { safeSize, query } = this.buildPaginationQuery(pageSize, bookmark);
    const actorRef = createHash('sha256')
      .update(`actor:${actorId}`)
      .digest('hex');
    return this.fetchPaginatedWithLegacyFallback(
      `/api/v1/workflow-events/actor/${actorRef}?${query}`,
      safeSize,
      () => this.getWorkflowEventsByActor(actorId),
    );
  }

  async getWorkflowEventsBySubject(
    subjectId: string,
  ): Promise<WorkflowEvent[]> {
    if (!this.enabled) return [];
    const subjectRef = createHash('sha256')
      .update(`actor:${subjectId}`)
      .digest('hex');
    const events = await this.gatewayRequest(
      `/api/v1/workflow-events/subject/${subjectRef}`,
    );
    return Array.isArray(events) ? (events as WorkflowEvent[]) : [];
  }

  async getWorkflowEventsBySubjectPaginated(
    subjectId: string,
    pageSize = 25,
    bookmark = '',
  ): Promise<PaginatedWorkflowEvents> {
    const { safeSize, query } = this.buildPaginationQuery(pageSize, bookmark);
    const subjectRef = createHash('sha256')
      .update(`actor:${subjectId}`)
      .digest('hex');
    return this.fetchPaginatedWithLegacyFallback(
      `/api/v1/workflow-events/subject/${subjectRef}?${query}`,
      safeSize,
      () => this.getWorkflowEventsBySubject(subjectId),
    );
  }

  private resultFromEvidence(
    evidence: LoanApplicationEvidence,
    input: LoanApplicationEvidenceInput,
    options: { blockNumber?: string; idempotentReplay?: boolean } = {},
  ): LoanApplicationEvidenceResult {
    this.assertEvidenceMatches(evidence, input);
    return {
      status: 'CONFIRMED',
      eventId: `LOAN_SUBMITTED:${input.loanId}`,
      transactionId: evidence.txId,
      blockNumber: options.blockNumber,
      recordedAt: evidence.recordedAt,
      idempotentReplay: options.idempotentReplay,
    };
  }

  /**
   * Records then re-queries the immutable Fabric evidence. Existing evidence
   * is reused only after every canonical field and application hash match.
   * A lost HTTP response after commit is reconciled by the post-failure query.
   */
  async recordLoanApplicationSubmitted(
    input: LoanApplicationEvidenceInput,
  ): Promise<LoanApplicationEvidenceResult> {
    const eventId = `LOAN_SUBMITTED:${input.loanId}`;
    if (!this.enabled) return { status: 'SKIPPED', eventId };
    this.assertGatewayAuthConfigured();

    try {
      const existing = await this.getLoanApplicationEvidence(input.loanId);
      if (existing) {
        return this.resultFromEvidence(existing, input, {
          idempotentReplay: true,
        });
      }
    } catch (error) {
      if (error instanceof BlockchainGatewayAuthorizationError) throw error;
      if (error instanceof BlockchainEvidenceIntegrityError) throw error;
      // Submit is itself idempotent on-chain. Continue so a transient read
      // outage does not prevent normal evidence creation.
    }

    try {
      const write = await this.gatewayRequest(
        '/api/v1/loan/application-submitted',
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            ...input,
            submittedAt: new Date(input.submittedAt).toISOString(),
            termMonths: String(input.termMonths),
          }),
        },
      );
      const evidence = await this.getLoanApplicationEvidence(input.loanId);
      if (!evidence) {
        throw new Error('BLOCKCHAIN_EVIDENCE_NOT_FOUND_AFTER_COMMIT');
      }
      return this.resultFromEvidence(evidence, input, {
        blockNumber: write?.blockNumber ? String(write.blockNumber) : undefined,
        idempotentReplay: write?.result?.idempotentReplay === true,
      });
    } catch (error) {
      if (error instanceof BlockchainGatewayAuthorizationError) throw error;
      if (error instanceof BlockchainEvidenceIntegrityError) throw error;
      // A Fabric commit may have succeeded while the HTTP response or Mongo
      // process failed. Query once more before declaring a write failure.
      try {
        const existing = await this.getLoanApplicationEvidence(input.loanId);
        if (existing) {
          return this.resultFromEvidence(existing, input, {
            idempotentReplay: true,
          });
        }
      } catch (recoveryError) {
        if (recoveryError instanceof BlockchainEvidenceIntegrityError) {
          throw recoveryError;
        }
      }
      throw error;
    }
  }
}

export function buildLoanApplicationEvidenceInput(
  loan: any,
): LoanApplicationEvidenceInput | null {
  if (
    !loan?.id ||
    !loan?.borrowerId ||
    loan.amount == null ||
    !loan.termMonths
  ) {
    return null;
  }
  const submittedAt = loan.submittedAt ?? loan.createdAt;
  if (!submittedAt) return null;
  const submittedDate = new Date(submittedAt);
  if (Number.isNaN(submittedDate.getTime())) return null;
  const principalAmount = Math.round(
    Number(loan.amount?.toString?.() ?? loan.amount),
  );
  if (!Number.isSafeInteger(principalAmount) || principalAmount <= 0)
    return null;
  const currency = String(loan.currency ?? 'VND').toUpperCase();
  const toNumberOrNull = (value: unknown) => {
    const number = Number(value);
    return Number.isFinite(number) ? number : null;
  };
  const toDateOrNull = (value: unknown) => {
    if (!value) return null;
    const date = new Date(value as string | number | Date);
    return Number.isNaN(date.getTime()) ? null : date.toISOString();
  };
  const preview =
    loan.acceptedRepaymentPreview &&
    typeof loan.acceptedRepaymentPreview === 'object'
      ? loan.acceptedRepaymentPreview
      : {};

  // This is the immutable, accepted submission snapshot. It deliberately
  // excludes workflow/audit fields (updatedAt, AI state and blockchain
  // mappings) so retries always derive exactly the same application hash.
  // Its content is hashed only; no purpose text or schedule details are
  // written to the Fabric evidence payload.
  const canonical = {
    acceptedInterestRatePerPeriod: String(
      loan.acceptedInterestRatePerPeriod ?? '',
    ),
    annualInterestRate: String(loan.annualInterestRate ?? ''),
    currency,
    expectedDisbursementDate: toDateOrNull(loan.expectedDisbursementDate),
    expectedNumberOfRepayments: toNumberOrNull(loan.expectedNumberOfRepayments),
    loanId: String(loan.id),
    loanProductId: toNumberOrNull(loan.loanProductId),
    preview: {
      fingerprint: String(preview.fingerprint ?? ''),
      installments: Array.isArray(preview.installments)
        ? preview.installments.map((installment: any) => ({
            dueDate: toDateOrNull(installment?.dueDate),
            installmentNumber: toNumberOrNull(installment?.installmentNumber),
            interest: toNumberOrNull(installment?.interest),
            principal: toNumberOrNull(installment?.principal),
            total: toNumberOrNull(installment?.total),
          }))
        : [],
      platformFee: toNumberOrNull(preview.platformFee),
      totalCost: toNumberOrNull(preview.totalCost),
      totalFees: toNumberOrNull(preview.totalFees),
      totalInterest: toNumberOrNull(preview.totalInterest),
      totalPrincipal: toNumberOrNull(preview.totalPrincipal),
      totalRepayment: toNumberOrNull(preview.totalRepayment),
    },
    principalAmount,
    productAmortizationType: String(loan.productAmortizationType ?? ''),
    productInterestRateFrequencyType: String(
      loan.productInterestRateFrequencyType ?? '',
    ),
    productInterestType: String(loan.productInterestType ?? ''),
    productRepaymentEvery: toNumberOrNull(loan.productRepaymentEvery),
    productRepaymentFrequencyType: String(
      loan.productRepaymentFrequencyType ?? '',
    ),
    purpose: String(loan.purpose ?? ''),
    submittedAt: submittedDate.toISOString(),
    termMonths: Number(loan.termMonths),
  };
  return {
    loanId: String(loan.id),
    borrowerRef: createHash('sha256')
      .update(`borrower:${String(loan.borrowerId)}`)
      .digest('hex'),
    principalAmount: String(principalAmount),
    currency,
    termMonths: Number(loan.termMonths),
    applicationHash: sha256Canonical(canonical),
    submittedAt: canonical.submittedAt,
  };
}
