import { ApiProperty } from '@nestjs/swagger';
import { IsString, MinLength } from 'class-validator';

export class P2pLoginDto {
  @ApiProperty({ example: '0399614016' })
  @IsString()
  phoneNumber!: string;

  @ApiProperty({ minLength: 1 })
  @IsString()
  @MinLength(1)
  password!: string;
}
