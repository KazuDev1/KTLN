import { IsBoolean, IsString } from 'class-validator';

export class AcceptInvestorExitDto {
  @IsBoolean()
  acceptTerms!: boolean;

  @IsString()
  transactionPin!: string;

  @IsString()
  smartOtp!: string;
}
