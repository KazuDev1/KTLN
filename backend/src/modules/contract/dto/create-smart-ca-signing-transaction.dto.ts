import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { IsOptional, IsString, MaxLength } from 'class-validator';
import { IsEntityId } from '@common/validators/is-entity-id.decorator';

export class CreateSmartCaSigningTransactionDto {
  @ApiPropertyOptional({
    description: 'The current server-issued loan application contract id.',
  })
  @IsOptional()
  @IsEntityId('ctr', 'HD')
  contractId?: string;

  @ApiPropertyOptional({
    description:
      'Credential to use. It may be omitted when the SmartCA account has exactly one valid credential.',
  })
  @IsOptional()
  @IsString()
  @MaxLength(256)
  credentialId?: string;
}
