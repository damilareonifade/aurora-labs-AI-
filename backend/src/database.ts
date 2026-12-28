/** The one place the database is configured, for the app, the migrations and the scripts. */
import { DataSourceOptions } from 'typeorm';
import { ChatMessageEntity } from './assistant/entities/chat-message.entity';
import { ChatThreadEntity } from './assistant/entities/chat-thread.entity';
import { EscalationUpdateEntity } from './assistant/entities/escalation-update.entity';
import { EscalationEntity } from './assistant/entities/escalation.entity';
import { CreateUsersTable1703000000001 } from './migrations/1703000000001-CreateUsersTable';
import { CreateWalletsTable1703000000002 } from './migrations/1703000000002-CreateWalletsTable';
import { CreateTransactionsTable1703000000003 } from './migrations/1703000000003-CreateTransactionsTable';
import { CreateAssistantTables1703000000004 } from './migrations/1703000000004-CreateAssistantTables';
import { CreateKnowledgeTables1703000000005 } from './migrations/1703000000005-CreateKnowledgeTables';
import { LinkAssistantTablesToUsers1703000000006 } from './migrations/1703000000006-LinkAssistantTablesToUsers';
import { TrackComplaints1703000000007 } from './migrations/1703000000007-TrackComplaints';
import { LoanProductEntity } from './loans/entities/loan-product.entity';
import { LoanEntity } from './loans/entities/loan.entity';
import { CreateSavingsAndLoans1703000000008 } from './migrations/1703000000008-CreateSavingsAndLoans';
import { SavingsPlanEntity } from './savings/entities/savings-plan.entity';
import { SavingsProductEntity } from './savings/entities/savings-product.entity';
import { TransactionEntity } from './transactions/entities/transaction.entity';
import { UserEntity } from './users/entities/user.entity';
import { WalletEntity } from './wallet/entities/wallet.entity';

export function databaseOptions(): DataSourceOptions {
  return {
    type: 'postgres',
    host: process.env.DB_HOST ?? 'localhost',
    port: parseInt(process.env.DB_PORT ?? '5434'),
    username: process.env.DB_USER ?? 'postgres',
    password: process.env.DB_PASS ?? '',
    database: process.env.DB_NAME ?? 'banking_db',
    entities: [
      UserEntity, WalletEntity, TransactionEntity,
      ChatThreadEntity, ChatMessageEntity, EscalationEntity, EscalationUpdateEntity,
      SavingsProductEntity, SavingsPlanEntity, LoanProductEntity, LoanEntity,
    ],
    migrations: [
      CreateUsersTable1703000000001,
      CreateWalletsTable1703000000002,
      CreateTransactionsTable1703000000003,
      CreateAssistantTables1703000000004,
      CreateKnowledgeTables1703000000005,
      LinkAssistantTablesToUsers1703000000006,
      TrackComplaints1703000000007,
      CreateSavingsAndLoans1703000000008,
    ],
    uuidExtension: 'pgcrypto',
    synchronize: false, // the migrations own the schema
  };
}
