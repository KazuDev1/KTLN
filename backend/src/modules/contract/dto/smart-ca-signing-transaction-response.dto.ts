import { ApiProperty } from '@nestjs/swagger';

export class SmartCaSigningTransactionResponseDto {
  @ApiProperty() transactionId!: string;
  @ApiProperty({ nullable: true }) providerTransactionId!: string | null;
  @ApiProperty() refTranId!: string;
  @ApiProperty({ enum: ['VNPT_SMART_CA', 'VNPT_SMART_CA_MOCK'] })
  provider!: string;
  @ApiProperty({ enum: ['MOCK', 'DEVELOPMENT', 'PRODUCTION'] })
  environment!: string;
  @ApiProperty({
    enum: [
      'CREATED',
      'PENDING_USER_CONFIRMATION',
      'SIGNED',
      'FAILED',
      'CANCELLED',
      'EXPIRED',
    ],
  })
  status!: string;
  @ApiProperty() contractId!: string;
  @ApiProperty() contractVersion!: number;
  @ApiProperty() contractHash!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  signedAt!: Date | null;
  @ApiProperty({ nullable: true }) credentialId!: string | null;
  @ApiProperty({ nullable: true }) providerStatus!: number | null;
  @ApiProperty({ nullable: true }) providerStatusDescription!: string | null;
  @ApiProperty({ nullable: true,
    description: 'User-facing next action. No deeplink or secret is returned.',
  })
  guidance!: string | null;
  @ApiProperty({ enum: ['MOCK', 'DEVELOPMENT', 'PRODUCTION'] })
  certificateEnvironment!: string;
  @ApiProperty({ nullable: true }) certificateStatus!: string | null;
}
