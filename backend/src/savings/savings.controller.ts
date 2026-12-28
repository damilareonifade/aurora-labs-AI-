import {
  Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseIntPipe, Post, Request, UseGuards,
} from '@nestjs/common';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { CreatePlanDto, SaveDto, WithdrawDto } from './dto';
import { quizQuestions } from './quiz';
import { SavingsService } from './savings.service';

@UseGuards(JwtAuthGuard)
@Controller('savings')
export class SavingsController {
  constructor(private readonly savings: SavingsService) {}

  @Get('products')
  products() {
    return this.savings.products();
  }

  @Get('quiz')
  quiz() {
    return { questions: quizQuestions() };
  }

  @Get('plans')
  plans(@Request() req: any) {
    return this.savings.plans(req.user.userId);
  }

  @Post('plans')
  create(@Request() req: any, @Body() dto: CreatePlanDto) {
    return this.savings.create(req.user.userId, dto);
  }

  @Post('plans/:id/deposit')
  @HttpCode(HttpStatus.OK)
  deposit(@Request() req: any, @Param('id', ParseIntPipe) id: number, @Body() dto: SaveDto) {
    return this.savings.deposit(req.user.userId, id, dto);
  }

  @Post('plans/:id/withdraw')
  @HttpCode(HttpStatus.OK)
  withdraw(@Request() req: any, @Param('id', ParseIntPipe) id: number, @Body() dto: WithdrawDto) {
    return this.savings.withdraw(req.user.userId, id, dto);
  }

  @Delete('plans/:id/withdrawal')
  cancel(@Request() req: any, @Param('id', ParseIntPipe) id: number) {
    return this.savings.cancelWithdrawal(req.user.userId, id);
  }
}
