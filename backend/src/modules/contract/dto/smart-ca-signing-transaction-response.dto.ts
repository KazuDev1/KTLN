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
  @ApiProperty({ enum: ['NOT_REQUIRED', 'REQUIRED', 'COMPLETED'] })
  reconciliationStatus!: string;
  @ApiProperty() contractId!: string;
  @ApiProperty() contractVersion!: number;
  @ApiProperty() contractHash!: string;
  @ApiProperty({ type: String, format: 'date-time' }) expiresAt!: Date;
  @ApiProperty({ nullable: true, type: String, format: 'date-time' })
  signedAt!: Date | null;
  @ApiProperty({ nullable: true }) credentialId!: string | null;
  @ApiProperty({ nullable: true }) providerStatus!: number | null;
  @ApiProperty({ nullable: true }) providerStatusDescription!: string | null;
  @ApiProperty({
    description: 'Safe metadata only; signed PDF content and private object key are never returned.',
    type: Object,
  })
  signedDocumentEvidence!: {
    failureCode: string | null;
    hash: string | null;
    sizeBytes: number | null;
    source: 'DATA_SIGNED' | 'URL' | 'DETACHED_SIGNATURE' | null;
    storageVerifiedAt: Date | null;
    verificationStatus:
      | 'NOT_VERIFIED'
      | 'STRUCTURALLY_VALID'
      | 'CRYPTOGRAPHICALLY_VERIFIED';
  };
  @ApiProperty({ nullable: true,
    description: 'User-facing next action. No deeplink or secret is returned.',
  })
  guidance!: string | null;
  @ApiProperty({ enum: ['MOCK', 'DEVELOPMENT', 'PRODUCTION'] })
  certificateEnvironment!: string;
  @ApiProperty({ nullable: true }) certificateStatus!: string | null;
}
