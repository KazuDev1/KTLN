import {
  IsString,
  Length,
  Matches,
  MaxLength,
  MinLength,
} from 'class-validator';

export class SubmitRescheduleRequestDto {
  @IsString()
  @Length(64, 64)
  @Matches(/^[a-f0-9]{64}$/)
  proposalHash!: string;

  @IsString()
  @MinLength(20)
  proposalToken!: string;

  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  reason!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  smartOtp!: string;
}
