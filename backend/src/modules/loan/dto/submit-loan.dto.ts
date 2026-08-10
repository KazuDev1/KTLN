import { ApiProperty } from '@nestjs/swagger';
import { IsString } from 'class-validator';

export class SubmitLoanDto {
  @ApiProperty({
    description:
      'The deterministic server-generated preview fingerprint from the repayment-preview endpoint to ensure terms have not changed',
  })
  @IsString()
  previewFingerprint!: string;
}
