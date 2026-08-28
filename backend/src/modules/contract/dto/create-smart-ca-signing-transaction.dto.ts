import { ApiProperty } from '@nestjs/swagger';
import { IsUUID } from 'class-validator';

export class CreateSmartCaSigningTransactionDto {
  @ApiProperty({
    description: 'The current server-issued loan application contract id.',
  })
  @IsUUID('4')
  contractId!: string;
}
