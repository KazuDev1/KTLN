import { ApiProperty } from '@nestjs/swagger';
import { IsEntityId } from '@common/validators/is-entity-id.decorator';

export class CreateSmartCaSigningTransactionDto {
  @ApiProperty({
    description: 'The current server-issued loan application contract id.',
  })
  @IsEntityId('ctr', 'HD')
  contractId!: string;
}
