import { IsString, Length } from 'class-validator';

export class CreateSettlementRequestDto {
  @IsString()
  @Length(4, 12)
  transactionPin!: string;

  @IsString()
  @Length(6, 8)
  smartOtp!: string;
}
