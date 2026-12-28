/** Chat (SSE and blocking), saved threads and the customer's escalations. */
import {
  BadGatewayException, Body, Controller, Delete, Get, HttpCode, HttpStatus, Param, ParseUUIDPipe,
  Post, Request, Res, UseGuards,
} from '@nestjs/common';
import { Response } from 'express';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { AssistantService, FAILED } from './assistant.service';
import { ChatDto, SavingsGameDto } from './dto/chat.dto';
import { ChatRateLimitGuard } from './safety/chat-rate-limit.guard';
import { Question } from './tools/ask-user';
import { TransferProposal } from './tools/registry';

@UseGuards(JwtAuthGuard)
@Controller('assistant')
export class AssistantController {
  constructor(private readonly assistant: AssistantService) {}

  @Post('chat/stream')
  @UseGuards(ChatRateLimitGuard)
  async chatStream(@Request() req: any, @Body() dto: ChatDto, @Res() res: Response) {
    const abort = new AbortController();
    res.on('close', () => abort.abort());
    const { threadId, events } = await this.assistant.startTurn(req.user.userId, dto, abort.signal);

    res.writeHead(HttpStatus.OK, {
      'Content-Type': 'text/event-stream',
      'Cache-Control': 'no-cache',
      'X-Accel-Buffering': 'no',
    });
    const send = (event: string, data: object) => {
      if (!res.writableEnded && !res.destroyed) res.write(`event: ${event}\ndata: ${JSON.stringify(data)}\n\n`);
    };
    send('thread', { threadId });
    for await (const event of events) {
      send(event.type, event.data);
      if (abort.signal.aborted) break;
    }
    send('done', {});
    res.end();
  }

  @Post('chat')
  @HttpCode(HttpStatus.OK)
  @UseGuards(ChatRateLimitGuard)
  async chat(@Request() req: any, @Body() dto: ChatDto) {
    const { threadId, events } = await this.assistant.startTurn(req.user.userId, dto);
    let answer = '';
    let questions: Question[] = [];
    let transfers: TransferProposal[] = [];
    let failed = false;
    for await (const event of events) {
      if (event.type === 'token') answer += event.data.text;
      else if (event.type === 'question') questions = event.data.questions;
      else if (event.type === 'transfer') transfers = [...transfers, event.data];
      else if (event.type === 'error') failed = true;
    }
    if (failed) throw new BadGatewayException(FAILED);
    return { threadId, answer, questions, transfers };
  }

  @Post('savings-game')
  @HttpCode(HttpStatus.OK)
  savingsGame(@Request() req: any, @Body() dto: SavingsGameDto) {
    return this.assistant.finishGame(req.user.userId, dto.answers, dto.threadId);
  }

  @Get('threads')
  listThreads(@Request() req: any) {
    return this.assistant.listThreads(req.user.userId);
  }

  @Get('threads/:id')
  getThread(@Request() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.assistant.getThread(req.user.userId, id);
  }

  @Delete('threads/:id')
  @HttpCode(HttpStatus.NO_CONTENT)
  deleteThread(@Request() req: any, @Param('id', ParseUUIDPipe) id: string) {
    return this.assistant.deleteThread(req.user.userId, id);
  }

  @Get('escalations')
  listEscalations(@Request() req: any) {
    return this.assistant.listEscalations(req.user.userId);
  }
}
