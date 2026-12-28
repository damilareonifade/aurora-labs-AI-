import { Type } from 'class-transformer';
import {
  IsBoolean, IsDate, IsIn, IsInt, IsNumber, IsOptional, IsString, Max, MaxLength, Min,
} from 'class-validator';
import { SavingsCode, SAVINGS_PRODUCTS } from './products';

const MAX_NAIRA = 1_000_000_000;

export class CreatePlanDto {
  @IsIn(SAVINGS_PRODUCTS.map((p) => p.code))
  product: SavingsCode;

  @IsInt()
  @Min(1)
  @Max(MAX_NAIRA)
  amount: number; // whole naira

  @IsOptional()
  @IsString()
  @MaxLength(60)
  name?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(MAX_NAIRA)
  targetAmount?: number;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  targetDate?: Date;

  @IsOptional()
  @IsInt()
  termDays?: number;
}

export class SaveDto {
  @IsInt()
  @Min(1)
  @Max(MAX_NAIRA)
  amount: number;
}

export class WithdrawDto {
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(MAX_NAIRA)
  amount?: number;

  @IsOptional()
  @IsBoolean()
  breakEarly?: boolean;
}
