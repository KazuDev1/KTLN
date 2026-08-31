import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEnum,
  IsOptional,
  IsString,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { IsEntityId } from '@common/validators/is-entity-id.decorator';

export const LOAN_APPLICATION_SIGNATURE_METHODS = [
  'HANDWRITTEN',
  'SMART_CA',
] as const;
export type LoanApplicationSignatureMethod =
  (typeof LOAN_APPLICATION_SIGNATURE_METHODS)[number];

export class SignLoanApplicationContractDto {
  @ApiProperty({
    description:
      'The currently displayed server-issued application contract id.',
  })
  @IsEntityId('ctr', 'HD')
  contractId!: string;

  @ApiProperty({
    description:
      'Borrower acknowledgement of the current application contract terms.',
  })
  @IsBoolean()
  consentAccepted!: boolean;

  @ApiProperty({ enum: LOAN_APPLICATION_SIGNATURE_METHODS })
  @IsEnum(LOAN_APPLICATION_SIGNATURE_METHODS)
  signatureMethod!: LoanApplicationSignatureMethod;

  @ApiProperty({
    description: 'SmartCA transaction bound to this exact contract.',
    required: false,
  })
  @IsOptional()
  @IsEntityId('sca')
  transactionId?: string;

  @ApiProperty({
    description:
      'Provider transaction reference, when completing a SmartCA signing transaction.',
    required: false,
  })
  @IsOptional()
  @IsString()
  providerTransactionId?: string;

  @ApiProperty({
    description: 'PNG data URI captured from the handwritten signature canvas.',
    required: false,
  })
  @ValidateIf(
    (input: SignLoanApplicationContractDto) =>
      input.signatureMethod === 'HANDWRITTEN',
  )
  @IsString()
  @MaxLength(3_000_000)
  signatureData?: string;
}
