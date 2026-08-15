import { IsIn, IsString } from 'class-validator';
import { SIMULATED_BANK } from '../constants/banking.constants';

export class LinkBankAccountDto {
  @IsString()
  @IsIn([SIMULATED_BANK.code])
  bankCode!: string;
}
