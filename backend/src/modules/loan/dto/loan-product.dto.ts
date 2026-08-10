import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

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

export class LoanProductResponse {
  @ApiProperty({ description: 'Fineract Loan Product ID', example: 1 })
  id!: number;

  @ApiProperty({ example: 'P2P Consumer Loan' })
  name!: string;

  @ApiProperty({ example: 'P2PC' })
  shortName!: string;

  @ApiPropertyOptional({ example: 'Personal consumer loan via P2P' })
  description?: string;

  @ApiProperty()
  currency!: CurrencyDto;

  @ApiProperty()
  principal!: ValueConstraintDto;

  @ApiProperty()
  term!: ValueConstraintDto;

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
}
