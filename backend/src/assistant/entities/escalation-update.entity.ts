import { Column, CreateDateColumn, Entity, Index, JoinColumn, ManyToOne, PrimaryGeneratedColumn } from 'typeorm';
import { EscalationEntity } from './escalation.entity';

/** What staff did about a complaint. The customer sees every one of these. */
@Index('idx_escalation_updates_escalation', ['escalationId', 'id'])
@Entity('escalation_updates')
export class EscalationUpdateEntity {
  @PrimaryGeneratedColumn()
  id: number;

  @Column({ name: 'escalation_id', type: 'uuid' })
  escalationId: string;

  @Column({ type: 'varchar', length: 20 })
  status: string; // the complaint's status from this update on

  @Column({ type: 'text' })
  note: string;

  @CreateDateColumn({ name: 'created_at', type: 'timestamptz' })
  createdAt: Date;

  @ManyToOne(() => EscalationEntity, { onDelete: 'CASCADE' })
  @JoinColumn({ name: 'escalation_id', foreignKeyConstraintName: 'FK_escalation_updates_escalation_id' })
  escalation: EscalationEntity;
}
