import { createHash } from 'crypto';
import { Injectable } from '@nestjs/common';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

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
  private explorerHealth?: {
    expires: number;
    connection: string;
    observedAt: string;
  };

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
