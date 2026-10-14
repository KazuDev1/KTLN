import { IsIn, IsNotEmpty, IsString, Length } from 'class-validator';

export class InvestorSettlementVoteDto {
  @IsIn(['APPROVE', 'REJECT'])
  decision!: 'APPROVE' | 'REJECT';

  @IsString()
  @Length(4, 12)
  transactionPin!: string;

  @IsString()
  @Length(6, 8)
  smartOtp!: string;
}

export class BorrowerSettlementDecisionDto {
  @IsString()
  @IsNotEmpty()
  quoteId!: string;

  @IsString()
  @IsNotEmpty()
  quoteToken!: string;

  @IsString()
  @Length(4, 12)
  transactionPin!: string;

  @IsString()
  @Length(6, 8)
  smartOtp!: string;
}

export class BorrowerSettlementRejectDto {
  @IsString()
  @Length(4, 12)
  transactionPin!: string;

  @IsString()
  @Length(6, 8)
  smartOtp!: string;
}
