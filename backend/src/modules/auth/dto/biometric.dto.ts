import { IsNotEmpty, IsOptional, IsString } from 'class-validator';

export class BiometricEnrollDto {
  @IsString()
  @IsNotEmpty()
  deviceId!: string;

  @IsString()
  @IsOptional()
  deviceName?: string;

  @IsString()
  @IsOptional()
  platform?: string;
}

export class BiometricLoginDto {
  @IsString()
  @IsNotEmpty()
  credential!: string;

  @IsString()
  @IsNotEmpty()
  deviceId!: string;
}

export class BiometricRevokeDto {
  @IsString()
  @IsNotEmpty()
  deviceId!: string;
}
