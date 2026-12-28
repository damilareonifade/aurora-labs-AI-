import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { TransactionEntity } from '../transactions/entities/transaction.entity';
import { KnowledgeModule } from '../knowledge/knowledge.module';
import { UsersModule } from '../users/users.module';
import { LoansModule } from '../loans/loans.module';
import { SavingsModule } from '../savings/savings.module';
import { WalletEntity } from '../wallet/entities/wallet.entity';
import { AgentService } from './agent.service';
import { ComplaintsController, StaffComplaintsController } from './complaints.controller';
import { ComplaintsService } from './complaints.service';
import { EscalationUpdateEntity } from './entities/escalation-update.entity';
import { AssistantController } from './assistant.controller';
import { AssistantService } from './assistant.service';
import { ChatMessageEntity } from './entities/chat-message.entity';
import { ChatThreadEntity } from './entities/chat-thread.entity';
import { EscalationEntity } from './entities/escalation.entity';
import { AnthropicBackend } from './llm/anthropic.backend';
import { LLM_BACKEND } from './llm/llm-backend';
import { ChatRateLimitGuard } from './safety/chat-rate-limit.guard';
import { ToolCatalog } from './tools/catalog';

@Module({
  imports: [
    TypeOrmModule.forFeature([
      WalletEntity, TransactionEntity, ChatThreadEntity, ChatMessageEntity, EscalationEntity, EscalationUpdateEntity,
    ]),
    UsersModule,
    KnowledgeModule,
    SavingsModule,
    LoansModule,
  ],
  controllers: [AssistantController, ComplaintsController, StaffComplaintsController],
  providers: [
    AssistantService,
    AgentService,
    ToolCatalog,
    ComplaintsService,
    ChatRateLimitGuard,
    { provide: LLM_BACKEND, useClass: AnthropicBackend },
  ],
})
export class AssistantModule {}
