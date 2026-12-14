import { ApiProperty } from '@nestjs/swagger';
import {
  IsBoolean,
  IsEmail,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';

export class StaffLoginDto {
  @ApiProperty({ example: 'admin@p2p.local' })
  @IsEmail()
  email!: string;

  @ApiProperty({ minLength: 12 })
  @IsString()
  @MinLength(12)
  password!: string;

  @IsOptional()
  @IsBoolean()
  remember?: boolean;

  @IsOptional()
  @IsString()
  turnstileToken?: string;
}
