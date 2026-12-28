/** The input model of each tool that takes arguments. */
import { IsIn, IsInt, IsNumber, IsOptional, IsString, Matches, Max, MaxLength, Min, MinLength } from 'class-validator';

const DATE = /^\d{4}-\d{2}-\d{2}$/;
const ACCOUNT = /^\d{10}$/;

export class PeriodInput {
  @IsOptional()
  @Matches(DATE, { message: 'from_date must be YYYY-MM-DD' })
  from_date?: string;

  @IsOptional()
  @Matches(DATE, { message: 'to_date must be YYYY-MM-DD' })
  to_date?: string;
}

export class TransactionsInput extends PeriodInput {
  @IsOptional()
  @IsIn(['credit', 'debit'])
  type?: 'credit' | 'debit';

  @IsOptional()
  @IsNumber()
  @Min(0)
  min_amount_naira?: number;

  @IsOptional()
  @Matches(ACCOUNT, { message: 'counterparty_account must be 10 digits' })
  counterparty_account?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  limit?: number;
}

export class RecipientInput {
  @Matches(ACCOUNT, { message: 'account_number must be 10 digits' })
  account_number: string;
}

export const CATEGORIES = [
  'missing_money', 'unrecognised_debit', 'wrong_transfer', 'deposit', 'account', 'other',
] as const;

export class SearchInput {
  @IsString()
  @MinLength(1)
  @MaxLength(500)
  query: string;
}

export class ReferenceInput {
  @IsString()
  @MinLength(1)
  @MaxLength(100)
  reference: string;
}

export class TransferInput extends RecipientInput {
  @IsInt({ message: 'amount_naira must be a whole number of naira' })
  @Min(1)
  amount_naira: number;
}

export class EscalateInput {
  @IsOptional()
  @IsIn(CATEGORIES)
  category?: string;

  @IsOptional()
  @IsString()
  @MaxLength(100)
  transaction_reference?: string;

  @IsString()
  @MinLength(1)
  @MaxLength(1000)
  question: string;

  @IsOptional()
  @IsString()
  @MaxLength(200)
  contact?: string;
}
