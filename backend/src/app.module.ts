import { Module } from '@nestjs/common';
import { TypeOrmModule } from '@nestjs/typeorm';
import { UsersModule } from './users/users.module';
import { AuthModule } from './auth/auth.module';
import { WalletModule } from './wallet/wallet.module';
import { TransactionsModule } from './transactions/transactions.module';
import { WebhookModule } from './webhook/webhook.module';

import { SavingsModule } from './savings/savings.module';
import { LoansModule } from './loans/loans.module';
import { databaseOptions } from './database';
import { KnowledgeModule } from './knowledge/knowledge.module';
import { AssistantModule } from './assistant/assistant.module';

@Module({
  imports: [
    TypeOrmModule.forRoot(databaseOptions()),
    UsersModule,
    AuthModule,
    WalletModule,
    SavingsModule,
    LoansModule,
    TransactionsModule,
    WebhookModule,
    AssistantModule,
    KnowledgeModule,
  ],
})
export class AppModule {}
