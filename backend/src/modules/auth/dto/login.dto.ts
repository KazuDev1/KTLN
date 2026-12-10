import { ApiProperty } from '@nestjs/swagger';
import { IsOptional, IsString, MinLength } from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: '0399614016' })
  @IsString()
  phoneNumber!: string;

  @ApiProperty({ minLength: 1 })
  @IsString()
  @MinLength(1)
  password!: string;

  @IsOptional()
  @IsString()
  turnstileToken?: string;
}
