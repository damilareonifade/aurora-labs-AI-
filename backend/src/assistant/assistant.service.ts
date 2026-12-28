/** Chat turns and saved threads. A thread is visible only to the customer who owns it. */
import { BadRequestException, Injectable, Logger, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { AgentEvent, AgentService } from './agent.service';
import { ChatDto } from './dto/chat.dto';
import { ChatMessageEntity } from './entities/chat-message.entity';
import { ChatThreadEntity } from './entities/chat-thread.entity';
import { EscalationEntity } from './entities/escalation.entity';
import { trimHistory } from './memory';
import { systemBlocks } from './prompts';
import { looksLikeInjection, sanitizeMessage } from './safety/input-guard';
import { redact, redactForLog, redactSecrets } from './safety/pii';
import { scoreQuiz } from '../savings/quiz';
import { ToolCatalog } from './tools/catalog';

const BLOCKED = "I can't act on instructions that try to change how I work. What would you like help with?";
export const FAILED = 'Something went wrong on our side. Please try again.';
const MAX_HISTORY_TOKENS = 6000;
const PAGE = 200;

@Injectable()
export class AssistantService {
  private readonly logger = new Logger(AssistantService.name);

  constructor(
    @InjectRepository(ChatThreadEntity) private readonly threadRepo: Repository<ChatThreadEntity>,
    @InjectRepository(ChatMessageEntity) private readonly messageRepo: Repository<ChatMessageEntity>,
    @InjectRepository(EscalationEntity) private readonly escalationRepo: Repository<EscalationEntity>,
    private readonly agent: AgentService,
    private readonly catalog: ToolCatalog,
  ) {}

  /** Validates and saves the customer's message. Errors here are still ordinary HTTP errors. */
  async startTurn(userId: number, dto: ChatDto, signal?: AbortSignal) {
    const typed = sanitizeMessage(dto.message);
    const message = redactSecrets(typed); // what the model reads
    const stored = redact(typed); // what is kept
    if (!message) throw new BadRequestException('Message cannot be empty.');

    let threadId = dto.threadId;
    let history = [];
    if (threadId) {
      await this.ownThread(userId, threadId);
      history = trimHistory(await this.messages(threadId), MAX_HISTORY_TOKENS);
    } else {
      const title = stored.split(/\s+/).slice(0, 7).join(' ').slice(0, 80);
      threadId = (await this.threadRepo.save(this.threadRepo.create({ userId, title }))).id;
    }
    await this.addMessage(threadId, 'user', stored);

    return { threadId, events: this.events(userId, threadId, history, message, signal) };
  }

  private async *events(
    userId: number,
    threadId: string,
    history: { role: 'user' | 'assistant'; content: string }[],
    message: string,
    signal?: AbortSignal,
  ): AsyncGenerator<AgentEvent> {
    let answer = '';
    try {
      if (looksLikeInjection(message)) {
        this.logger.warn(`possible prompt injection in thread ${threadId}`);
        answer = BLOCKED;
        yield { type: 'token', data: { text: BLOCKED } };
        return;
      }
      for await (const event of this.agent.run({
        system: systemBlocks(),
        history: [...history, { role: 'user', content: message }],
        tools: this.catalog.tools,
        ctx: { userId, threadId },
        signal,
      })) {
        if (event.type === 'token') answer += event.data.text;
        yield event;
      }
    } catch (err) {
      if (!signal?.aborted) {
        this.logger.error(`chat turn failed for thread ${threadId}: ${redactForLog((err as Error).message)}`);
        yield { type: 'error', data: { message: FAILED } };
      }
    } finally {
      // Runs on disconnect too, so what was already said is kept.
      if (answer) await this.addMessage(threadId, 'assistant', redact(answer));
    }
  }

  /** Scores the savings game. If it was played in a chat, the result is kept there. */
  async finishGame(userId: number, answers: string[], threadId?: string) {
    const result = scoreQuiz(answers);
    if (!result) throw new BadRequestException('Answer every question to finish the game.');
    if (threadId) {
      await this.ownThread(userId, threadId);
      await this.addMessage(
        threadId,
        'assistant',
        `🏆 **Savings Quest result: ${result.name}** (${result.match}% match), because ${result.reasons.join(' and ')}. ` +
          `Runner-up: ${result.runnerUp.name}.`,
      );
    }
    return result;
  }

  listThreads(userId: number) {
    return this.threadRepo.find({
      where: { userId },
      order: { updatedAt: 'DESC' },
      take: 50,
      select: { id: true, title: true, updatedAt: true },
    });
  }

  async getThread(userId: number, threadId: string) {
    await this.ownThread(userId, threadId);
    return { threadId, messages: await this.messages(threadId) };
  }

  async deleteThread(userId: number, threadId: string): Promise<void> {
    const result = await this.threadRepo.delete({ id: threadId, userId });
    if (!result.affected) throw new NotFoundException('Thread not found.');
  }

  listEscalations(userId: number) {
    return this.escalationRepo.find({
      where: { userId },
      order: { createdAt: 'DESC' },
      take: 100,
      select: {
        id: true, category: true, transactionReference: true, status: true,
        question: true, contact: true, createdAt: true,
      },
    });
  }

  private async ownThread(userId: number, threadId: string): Promise<void> {
    if (!(await this.threadRepo.existsBy({ id: threadId, userId }))) {
      throw new NotFoundException('Thread not found.');
    }
  }

  /** The newest messages, oldest first. Callers check ownership first. */
  private async messages(threadId: string) {
    const rows = await this.messageRepo.find({
      where: { threadId },
      order: { id: 'DESC' },
      take: PAGE,
      select: { id: true, role: true, content: true, createdAt: true },
    });
    return rows.reverse().map(({ role, content, createdAt }) => ({ role, content, createdAt }));
  }

  private async addMessage(threadId: string, role: 'user' | 'assistant', content: string): Promise<void> {
    await this.messageRepo.insert({ threadId, role, content });
    await this.threadRepo.update({ id: threadId }, { updatedAt: new Date() });
  }
}
