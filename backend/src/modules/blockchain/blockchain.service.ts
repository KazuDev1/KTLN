import { Injectable } from '@nestjs/common';

export type BlockchainOperation =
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
// boundary; the concrete gateway adapter can be added without leaking Fabric
// SDK objects into Borrower or Investor modules.
@Injectable()
export class BlockchainService {
  assertTransactionId(transactionId: string): string {
    if (!/^[A-Fa-f0-9]{32,128}$/.test(transactionId)) {
      throw new Error('Invalid Hyperledger Fabric transaction ID');
    }
    return transactionId;
  }
}
