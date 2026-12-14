import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import type { AiLoanIntent } from '../loan-risk-prediction.constants';

class CurrencyDto {
  @ApiProperty({ example: 'VND' })
  code!: string;

  @ApiProperty({ example: 'Vietnamese Dong' })
  name!: string;

  @ApiProperty({ example: 0 })
  decimalPlaces!: number;
}

class ValueConstraintDto {
  @ApiProperty({ example: 1000000 })
  default!: number;

  @ApiPropertyOptional({ example: 500000 })
  min?: number;

  @ApiPropertyOptional({ example: 10000000 })
  max?: number;
}

class PlatformFeeDto {
  @ApiProperty({ example: 'P2P Platform Service Fee' })
  name!: string;

  @ApiProperty({ example: 'PERCENT_OF_AMOUNT' })
  calculationType!: string;

  @ApiProperty({ example: 1 })
  rate!: number;

  @ApiProperty({ example: 'DISBURSEMENT' })
  chargeTime!: string;

  @ApiProperty({ example: 'VND' })
  currency!: string;
}

export class LoanProductResponse {
  @ApiProperty({ description: 'Fineract Loan Product ID', example: 1 })
  id!: number;

  @ApiProperty({ example: 'P2P Consumer Loan' })
  name!: string;

  @ApiProperty({ example: 'P2PC' })
  shortName!: string;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Backend-owned AI/model purpose category derived from the product short name. Null means the product is not eligible for loan preview.',
    example: 'PERSONAL',
  })
  purposeCategory!: AiLoanIntent | null;

  @ApiPropertyOptional({
    nullable: true,
    description:
      'Canonical AI/model loan intent derived from the product. This is the value used in preview and loan payloads.',
    example: 'PERSONAL',
  })
  loanIntent!: AiLoanIntent | null;

  @ApiPropertyOptional({ example: 'Personal consumer loan via P2P' })
  description?: string;

  @ApiProperty()
  currency!: CurrencyDto;

  @ApiProperty()
  principal!: ValueConstraintDto;

  @ApiProperty({
    description: 'Absolute Fineract product minimum principal',
    example: 100000,
  })
  minPrincipal!: number;

  @ApiProperty({
    description: 'Absolute Fineract product maximum principal',
    example: 100000000,
  })
  maxPrincipal!: number;

  @ApiProperty({
    description:
      'Minimum principal permitted by the current borrower DEV policy',
    example: 100000,
  })
  borrowerMinPrincipal!: number;

  @ApiProperty({
    description:
      'Maximum principal permitted by the current borrower DEV policy',
    example: 5000000,
  })
  borrowerMaxPrincipal!: number;

  @ApiProperty({
    description:
      'Minimum principal available after product and borrower limits are intersected',
    example: 100000,
  })
  effectiveMinPrincipal!: number;

  @ApiProperty({
    description:
      'Maximum principal available after product and borrower limits are intersected',
    example: 5000000,
  })
  effectiveMaxPrincipal!: number;

  @ApiProperty({
    description:
      'Whether the borrower has an available principal range for this product',
  })
  eligibleForProduct!: boolean;

  @ApiProperty()
  term!: ValueConstraintDto;

  @ApiProperty({
    description: 'Canonical constraints used by loan application validation',
  })
  applicationConstraints!: {
    principal: {
      min: number;
      max: number;
      step: number;
      integer: boolean;
      currency: string;
    };
    term: { minMonths: number; maxMonths: number; stepMonths: number };
    requestedInterestRate: {
      min: number;
      max: number;
      decimalPlaces: number;
      unit: string;
      step: number;
    };
  };

  @ApiProperty({ example: 'Months' })
  termFrequencyType!: string;

  @ApiProperty()
  interest!: ValueConstraintDto;

  @ApiProperty({ example: 'Per month' })
  interestFrequencyType!: string;

  @ApiProperty({ example: 'Equal installments' })
  amortizationType!: string;

  @ApiProperty({ example: 'Flat' })
  interestType!: string;

  @ApiPropertyOptional({ type: PlatformFeeDto })
  platformFee?: PlatformFeeDto;
}
