import {
  BadRequestException,
  Controller,
  Get,
  NotFoundException,
  Query,
  Header,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { createHash } from 'crypto';
import { Public } from '@common/decorators/public.decorator';
import { AppUserOnly } from '@common/decorators/app-user-only.decorator';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { BlockchainService } from './blockchain.service';

@Controller({ path: 'blockchain-explorer', version: '1' })
export class ExplorerController {
  constructor(
    private readonly blockchain: BlockchainService,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
  ) {}

  @Get('overview')
  @Public()
  @SecurityRateLimit({
    identifiers: ['ip'],
    key: 'explorer-overview',
    limit: 30,
    ttlSeconds: 60,
  })
  overview() {
    return this.blockchain.explorerOverview();
  }

  @Get('evidence')
  @AppUserOnly()
  @Header('Cache-Control', 'no-store')
  @SecurityRateLimit({
    identifiers: ['user'],
    key: 'explorer-evidence',
    limit: 20,
    ttlSeconds: 60,
  })
  async evidence(
    @CurrentUser() user: AuthenticatedUser,
    @Query('q') query: string,
  ) {
    if (typeof query !== 'string' || !/^[A-Za-z0-9_-]{1,128}$/.test(query)) {
      throw new BadRequestException('INVALID_EXPLORER_QUERY');
    }
    // Ownership is part of the database predicate, including transaction lookup.
    // Missing and non-owned records deliberately have the same response.
    const loan = await this.loans
      .findOne({
        borrowerId: user.id,
        $or: [
          { id: query },
          { referenceCode: query },
          { blockchainTxId: query },
        ],
      })
      .select(
        'id blockchainStatus blockchainTxId blockchainEventId blockchainBlockNumber blockchainRecordedAt',
      )
      .lean()
      .exec();
    if (!loan) throw new NotFoundException('EVIDENCE_NOT_FOUND');
    const base = {
      loanId: loan.id,
      storedStatus: loan.blockchainStatus ?? 'NOT_RECORDED',
      transactionId: loan.blockchainTxId ?? null,
      eventId: loan.blockchainEventId ?? null,
      blockNumber: loan.blockchainBlockNumber ?? null,
      recordedAt: loan.blockchainRecordedAt ?? null,
      applicationHash: null as string | null,
      channel: null,
      chaincode: null,
      verification: 'NOT_CHECKED',
      source: 'PERSISTED_MAPPING',
      checkedAt: new Date().toISOString(),
    };
    try {
      const evidence = await this.blockchain.getLoanApplicationEvidence(
        loan.id,
      );
      if (!evidence) {
        const overview = await this.blockchain.explorerOverview();
        return {
          ...base,
          verification:
            overview.connection === 'DISABLED'
              ? 'DISABLED'
              : 'LEDGER_NOT_FOUND',
        };
      }
      const borrowerRef = createHash('sha256')
        .update(`borrower:${user.id}`)
        .digest('hex');
      if (
        evidence.loanId !== loan.id ||
        evidence.borrowerRef !== borrowerRef ||
        evidence.docType !== 'loanApplicationEvidence' ||
        evidence.eventType !== 'LOAN_APPLICATION_SUBMITTED' ||
        !/^[a-fA-F0-9]{64}$/.test(evidence.txId) ||
        !/^[a-fA-F0-9]{64}$/.test(evidence.applicationHash) ||
        !Number.isFinite(Date.parse(evidence.recordedAt)) ||
        (loan.blockchainTxId && loan.blockchainTxId !== evidence.txId)
      )
        return { ...base, verification: 'MISMATCH' };
      // This proves ledger presence + identity/transaction mapping, not a
      // recomputed hash of the current application, PDF, signature or settlement.
      return {
        ...base,
        transactionId: evidence.txId,
        eventId: `LOAN_SUBMITTED:${loan.id}`,
        recordedAt: evidence.recordedAt,
        applicationHash: evidence.applicationHash,
        verification: 'LEDGER_MATCH',
        source: 'FABRIC_GATEWAY_READ',
      };
    } catch {
      return { ...base, verification: 'UNAVAILABLE' };
    }
  }
}
