/** A customer's complaints: where each one stands and the conversation it came from. */
import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository } from 'typeorm';
import { ChatMessageEntity } from './entities/chat-message.entity';
import { EscalationUpdateEntity } from './entities/escalation-update.entity';
import { EscalationEntity } from './entities/escalation.entity';

export const STATUSES = ['open', 'in_progress', 'resolved'] as const;

@Injectable()
export class ComplaintsService {
  constructor(
    @InjectRepository(EscalationEntity) private readonly complaints: Repository<EscalationEntity>,
    @InjectRepository(EscalationUpdateEntity) private readonly updates: Repository<EscalationUpdateEntity>,
    @InjectRepository(ChatMessageEntity) private readonly messages: Repository<ChatMessageEntity>,
  ) {}

  /** Newest first, each with its latest update. With no userId: everyone's, for staff. */
  async list(userId?: number) {
    const rows = await this.complaints.find({
      where: userId === undefined ? {} : { userId },
      order: { createdAt: 'DESC' },
      take: 100,
    });
    const updates = rows.length
      ? await this.updates.find({ where: { escalationId: In(rows.map((r) => r.id)) }, order: { id: 'ASC' } })
      : [];
    const latest = new Map(updates.map((u) => [u.escalationId, u])); // the last one wins
    return rows.map((r) => this.summary(r, latest.get(r.id)));
  }

  /** One complaint of this customer's, with its history and conversation. */
  async get(userId: number, id: string) {
    // userId in the query: someone else's complaint is simply not found.
    const complaint = await this.complaints.findOneBy({ id, userId });
    if (!complaint) throw new NotFoundException('Complaint not found.');
    const updates = await this.updates.find({ where: { escalationId: id }, order: { id: 'ASC' } });
    const conversation = complaint.threadId
      ? await this.messages.find({
          // The thread must be theirs too.
          where: { threadId: complaint.threadId, thread: { userId } },
          order: { id: 'ASC' },
          take: 200,
        })
      : [];
    return {
      ...this.summary(complaint, updates.at(-1)),
      updates: updates.map(({ id, status, note, createdAt }) => ({ id, status, note, createdAt })),
      conversation: conversation.map(({ id, role, content, createdAt }) => ({ id, role, content, createdAt })),
    };
  }

  async addUpdate(id: string, status: string, note: string) {
    await this.complaints.manager.transaction(async (db) => {
      const result = await db.update(EscalationEntity, { id }, { status });
      if (!result.affected) throw new NotFoundException('Complaint not found.');
      await db.insert(EscalationUpdateEntity, { escalationId: id, status, note });
    });
    return { id, status, note };
  }

  private summary(c: EscalationEntity, latest?: EscalationUpdateEntity) {
    return {
      id: c.id,
      reference: c.id.slice(0, 8),
      category: c.category,
      question: c.question,
      transactionReference: c.transactionReference,
      status: c.status,
      createdAt: c.createdAt,
      updatedAt: latest?.createdAt ?? c.createdAt,
      latestNote: latest?.note ?? null,
    };
  }
}
