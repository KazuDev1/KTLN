import { ApiProperty } from '@nestjs/swagger';
import {
  IsEmail,
  IsOptional,
  IsString,
  MinLength,
  ValidateIf,
} from 'class-validator';

export class LoginDto {
  @ApiProperty({ example: 'admin@example.com' })
  @IsOptional()
  @ValidateIf((value: LoginDto) => !value.phoneNumber)
  @IsEmail()
  email?: string;

  @ApiProperty({ example: '0399614016', required: false })
  @IsOptional()
  @ValidateIf((value: LoginDto) => !value.email)
  @IsString()
  phoneNumber?: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  password!: string;
}
