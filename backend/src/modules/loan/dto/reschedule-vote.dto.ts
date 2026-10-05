import { IsIn, IsString, Matches } from 'class-validator';

export class CastRescheduleVoteDto {
  @IsIn(['APPROVE', 'REJECT'])
  decision!: 'APPROVE' | 'REJECT';

  @IsString()
  @Matches(/^\d{6}$/)
  smartOtp!: string;
}
