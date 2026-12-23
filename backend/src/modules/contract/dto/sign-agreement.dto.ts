import {
  IsString,
  IsIn,
  IsOptional,
  Matches,
  IsInt,
  Min,
  MaxLength,
  Equals,
  ValidateIf,
} from 'class-validator';
export class StartAgreementDto {
  @IsString() @MaxLength(100) contractId!: string;
  @IsOptional() @IsString() @MaxLength(300) credentialId?: string;
}
export class AgreementVersionDto {
  @IsString() @MaxLength(100) contractId!: string;
  @IsInt() @Min(1) version!: number;
  @Matches(/^[a-f0-9]{64}$/) documentHash!: string;
  @IsOptional() @IsString() @MaxLength(500) reason?: string;
}
export class SignAgreementDto extends AgreementVersionDto {
  @Equals(true) consentAccepted!: boolean;
  @IsIn(['HANDWRITTEN', 'SMART_CA']) signatureMethod!:
    'HANDWRITTEN' | 'SMART_CA';
  @ValidateIf((o) => o.signatureMethod === 'HANDWRITTEN')
  @IsString()
  @MaxLength(3000000)
  signatureData?: string;
  @ValidateIf((o) => o.signatureMethod === 'HANDWRITTEN')
  @IsString()
  @Matches(/^\d{6}$/)
  transactionPin?: string;
  @ValidateIf((o) => o.signatureMethod === 'HANDWRITTEN')
  @IsString()
  @Matches(/^\d{6}$/)
  smartOtp?: string;
  @ValidateIf((o) => o.signatureMethod === 'SMART_CA')
  @IsString()
  @MaxLength(300)
  transactionId?: string;
}
