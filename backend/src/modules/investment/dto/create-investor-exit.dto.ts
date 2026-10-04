import { IsBoolean, IsOptional, IsString, Matches } from 'class-validator';

export class CreateInvestorExitDto {
  @IsBoolean()
  acceptTerms!: boolean;

  @IsBoolean()
  acceptAccruedInterestWaiver!: boolean;

  @IsOptional()
  @Matches(/^\d+(?:\.\d{1,2})?$/)
  requestedPrincipal?: string;

  @IsString()
  transactionPin!: string;

  @IsString()
  smartOtp!: string;
}
