import { IsIn, IsNotEmpty, IsString, MaxLength } from 'class-validator';
import { STATUSES } from '../complaints.service';

export class ComplaintUpdateDto {
  @IsIn(STATUSES)
  status: string;

  /** Shown to the customer as written. */
  @IsString()
  @IsNotEmpty()
  @MaxLength(1000)
  note: string;
}
