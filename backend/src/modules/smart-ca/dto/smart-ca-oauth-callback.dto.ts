import { IsNotEmpty, IsString, MaxLength } from 'class-validator';

export class SmartCaOAuthCallbackDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(4096)
  code!: string;

  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  state!: string;
}

export class SmartCaOAuthLaunchDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(512)
  state!: string;
}
