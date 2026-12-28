import { Body, Controller, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Request, UseGuards } from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { BorrowDto, RepayDto } from './dto';
import { LoansService } from './loans.service';

@UseGuards(JwtAuthGuard)
@Controller('loans')
export class LoansController {
  constructor(private readonly loansService: LoansService) {}

  @Get('products')
  products(@Request() req: any) {
    return this.loansService.products(req.user.userId);
  }

  @Get()
  loans(@Request() req: any) {
    return this.loansService.loans(req.user.userId);
  }

  @Post()
  borrow(@Request() req: any, @Body() dto: BorrowDto) {
    return this.loansService.borrow(req.user.userId, dto);
  }

  @Post(':id/repay')
  @HttpCode(HttpStatus.OK)
  repay(@Request() req: any, @Param('id', ParseIntPipe) id: number, @Body() dto: RepayDto) {
    return this.loansService.repay(req.user.userId, id, dto);
  }
}
