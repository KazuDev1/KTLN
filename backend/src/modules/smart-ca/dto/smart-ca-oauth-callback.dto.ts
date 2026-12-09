import { IsNotEmpty, IsOptional, IsString, MaxLength } from 'class-validator';

export class SmartCaOAuthCallbackDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  state!: string;

  /** OAuth servers may echo the granted scopes on a successful callback. */
  @IsOptional()
  @IsString()
  @MaxLength(1024)
  scope?: string;
}

export class SmartCaOAuthLaunchDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  state!: string;
}

export class SmartCaStartAuthorizationDto {
  @IsOptional()
  @IsString()
  @MaxLength(512)
  redirectTarget?: string;
}
