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
import {
  LOAN_APPLICATION_SIGNATURE_METHODS,
  type LoanApplicationSignatureMethod,
} from './sign-loan-application-contract.dto';

export class SignFundedContractDto {
  @ApiProperty({ description: 'Borrower acknowledgement of funded terms.' })
  @IsBoolean()
  consentAccepted!: boolean;

  @ApiProperty({ enum: LOAN_APPLICATION_SIGNATURE_METHODS })
  @IsEnum(LOAN_APPLICATION_SIGNATURE_METHODS)
  signatureMethod!: LoanApplicationSignatureMethod;

  @ApiProperty({
    description: 'PNG data URI captured from the handwritten signature canvas.',
    required: false,
  })
  @ValidateIf(
    (input: SignFundedContractDto) => input.signatureMethod === 'HANDWRITTEN',
  )
  @IsString()
  @MaxLength(3_000_000)
  signatureData?: string;

  @ApiProperty({
    description: 'Optional SmartCA transaction.',
    required: false,
  })
  @IsOptional()
  @IsEntityId('sca')
  transactionId?: string;
}
