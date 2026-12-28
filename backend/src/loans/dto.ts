import { IsIn, IsInt, IsNumber, Max, Min } from 'class-validator';
import { LOAN_PRODUCTS, LoanCode } from './products';

export class BorrowDto {
  @IsIn(LOAN_PRODUCTS.map((p) => p.code))
  product: LoanCode;

  @IsInt()
  @Min(1)
  @Max(1_000_000_000)
  amount: number; // whole naira
}

export class RepayDto {
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0.01)
  @Max(1_000_000_000)
  amount: number; // naira; anything above what is owed is not taken
}
