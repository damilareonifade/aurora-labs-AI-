import { JoinColumn, ManyToOne, Column, CreateDateColumn, Entity, Index, PrimaryGeneratedColumn } from 'typeorm';
import { ChatThreadEntity } from './chat-thread.entity';
import { UserEntity } from '../../users/entities/user.entity';

/** A question the assistant could not answer and the customer asked to pass on. */
@Index('idx_escalations_user', ['userId', 'createdAt'])
@Entity('escalations')
export class EscalationEntity {
  @PrimaryGeneratedColumn('uuid')
  id: string;

  @Column({ name: 'user_id' })
  userId: number;

  @Column({ type: 'varchar', length: 30, default: 'other' })
  category: string;

  @Column({ name: 'transaction_reference', type: 'varchar', length: 100, default: '' })
  transactionReference: string;

  @Column({ type: 'varchar', length: 20, default: 'open' })
  status: string;

  @Column({ type: 'text' })
  question: string;

  @Column({ type: 'varchar', length: 200, default: '' })
  contact: string;

  /** The conversation it was raised in. Null once the customer deletes that conversation. */
  @Column({ name: 'thread_id', type: 'uuid', nullable: true })
  threadId: string | null;

  @ManyToOne(() => ChatThreadEntity, { onDelete: 'SET NULL' })
  @JoinColumn({ name: 'thread_id', foreignKeyConstraintName: 'FK_escalations_thread_id' })
  thread: ChatThreadEntity;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => UserEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'user_id', foreignKeyConstraintName: 'FK_escalations_user_id' })
  user: UserEntity;
}
