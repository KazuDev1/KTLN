import { Transform } from 'class-transformer';
import {
  IsDateString,
  IsInt,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export class ReschedulePreviewRequestDto {
  @IsDateString({ strict: true })
  requestedFirstDueDate!: string;

  @IsInt()
  @Min(0)
  @Max(3)
  additionalPeriods = 0;

  @Transform(({ value }) => (typeof value === 'string' ? value.trim() : value))
  @IsString()
  @MinLength(10)
  @MaxLength(2000)
  reason!: string;
}
