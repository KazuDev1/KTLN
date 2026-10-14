import { ApiProperty } from '@nestjs/swagger';
import { IsString, Matches } from 'class-validator';

export class CheckSmartCaCertificateDto {
  @ApiProperty({
    description:
      'Identity number matching the approved eKYC profile. Never persisted.',
  })
  @IsString()
  @Matches(/^[0-9]{9,12}$/)
  citizenId!: string;
}
