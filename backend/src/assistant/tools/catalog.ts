/**
 * The tool catalog: every tool the assistant can call.
 * Adding a tool = add one entry here (and its input model in inputs.ts).
 *
 * Nothing here can move, hold or create funds. prepare_transfer only fills in a card that
 * the customer confirms, and the app then calls the ordinary transfer route.
 */
import { Injectable, Logger } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { In, Repository, SelectQueryBuilder } from 'typeorm';
import { TransactionEntity } from '../../transactions/entities/transaction.entity';
import { LoansService } from '../../loans/loans.service';
import { quizQuestions } from '../../savings/quiz';
import { SavingsService } from '../../savings/savings.service';
import { KnowledgeStore } from '../../knowledge/knowledge.store';
import { UsersService } from '../../users/users.service';
import { WalletEntity } from '../../wallet/entities/wallet.entity';
import { EscalationUpdateEntity } from '../entities/escalation-update.entity';
import { EscalationEntity } from '../entities/escalation.entity';
import { redactForLog, redactSecrets } from '../safety/pii';
import { ASK_USER, normaliseQuestions } from './ask-user';
import { lagosDay, lagosTime, naira } from './format';
import { parseInput } from './input';
import {
  CATEGORIES, EscalateInput, PeriodInput, RecipientInput, ReferenceInput, SearchInput, TransactionsInput, TransferInput,
} from './inputs';
import { Tool, ToolContext, ToolInputError, ToolOutput } from './registry';

const PERIOD_PROPERTIES = {
  from_date: { type: 'string', description: 'First day to include, YYYY-MM-DD (Lagos time).' },
  to_date: { type: 'string', description: 'Last day to include, YYYY-MM-DD (Lagos time).' },
};

function maskEmail(email: string): string {
  const [name, domain] = email.split('@');
  return `${name.slice(0, 2)}***@${domain}`;
}

@Injectable()
export class ToolCatalog {
  constructor(
    @InjectRepository(WalletEntity) private readonly walletRepo: Repository<WalletEntity>,
    @InjectRepository(TransactionEntity) private readonly txnRepo: Repository<TransactionEntity>,
    @InjectRepository(EscalationEntity) private readonly escalationRepo: Repository<EscalationEntity>,
    private readonly usersService: UsersService,
    private readonly knowledge: KnowledgeStore,
    private readonly savings: SavingsService,
    private readonly loans: LoansService,
  ) {}

  readonly tools: Tool[] = [
    {
      label: 'Asking you a question',
      definition: {
        name: ASK_USER,
        description:
          'Ask the user to choose from a short list; the app shows a picker. Use it only when the ' +
          'decision is theirs and you cannot settle it from the conversation, a tool or an obvious ' +
          'default. Open-ended questions go in prose instead. Calling it ends your turn, so put every ' +
          'question in one call and call no other tool with it.',
        input_schema: {
          type: 'object',
          properties: {
            questions: {
              type: 'array',
              minItems: 1,
              maxItems: 4,
              items: {
                type: 'object',
                properties: {
                  question: { type: 'string', description: 'A full question.' },
                  multiSelect: { type: 'boolean', description: 'Allow several options.' },
                  options: {
                    type: 'array',
                    items: {
                      type: 'object',
                      properties: { label: { type: 'string' }, description: { type: 'string' } },
                      required: ['label'],
                    },
                  },
                },
                required: ['question', 'options'],
              },
            },
          },
          required: ['questions'],
        },
      },
      run: async (_ctx, args: any) => {
        const questions = normaliseQuestions(args?.questions);
        if (!questions.length) {
          throw new ToolInputError("ask_user needs a non-empty 'questions' array, or ask in prose");
        }
        return { questions };
      },
    },
    {
      label: 'Searching the help documents',
      definition: {
        name: 'search_knowledge_base',
        description:
          "Search AuroraLabs' documents: how to use the app, processes, policies and FAQs. Returns text " +
          'passages with their source. Never use it for facts about this customer, such as balances or ' +
          'transactions; the other tools hold those.',
        input_schema: {
          type: 'object',
          properties: { query: { type: 'string', description: 'What to look for, in plain words.' } },
          required: ['query'],
        },
      },
      run: (_ctx, args) => this.searchKnowledge(parseInput(SearchInput, args)),
    },
    {
      label: 'Checking your account',
      definition: {
        name: 'get_account_summary',
        description: "The signed-in customer's account number, current balance and currency.",
        input_schema: { type: 'object', properties: {} },
      },
      run: (ctx) => this.accountSummary(ctx),
    },
    {
      label: 'Looking through your transactions',
      definition: {
        name: 'get_transactions',
        description:
          "The signed-in customer's transactions, newest first, with optional filters. Use it to find " +
          'particular payments. For totals use summarize_transactions: this list is capped.',
        input_schema: {
          type: 'object',
          properties: {
            ...PERIOD_PROPERTIES,
            type: { type: 'string', enum: ['credit', 'debit'], description: 'credit = money in.' },
            min_amount_naira: { type: 'number', description: 'Smallest amount to include, in naira.' },
            counterparty_account: { type: 'string', description: '10-digit account on the other side.' },
            limit: { type: 'integer', description: 'How many to return, 1 to 50. Default 10.' },
          },
        },
      },
      run: (ctx, args) => this.transactions(ctx, parseInput(TransactionsInput, args)),
    },
    {
      label: 'Adding up your transactions',
      definition: {
        name: 'summarize_transactions',
        description:
          "Exact totals of the signed-in customer's money in and money out over a period. " +
          'With no dates it covers all time.',
        input_schema: { type: 'object', properties: PERIOD_PROPERTIES },
      },
      run: (ctx, args) => this.summary(ctx, parseInput(PeriodInput, args)),
    },
    {
      label: 'Verifying the account',
      definition: {
        name: 'verify_recipient',
        description:
          'Check that a AuroraLabs account number exists before the customer sends money to it. ' +
          'Returns a masked email to confirm the person. It does not send money.',
        input_schema: {
          type: 'object',
          properties: { account_number: { type: 'string', description: 'The 10-digit account number.' } },
          required: ['account_number'],
        },
      },
      run: (_ctx, args) => this.verifyRecipient(parseInput(RecipientInput, args)),
    },
    {
      label: 'Tracing that payment',
      definition: {
        name: 'find_transaction',
        description: "Look up one of the signed-in customer's transactions by its reference.",
        input_schema: {
          type: 'object',
          properties: { reference: { type: 'string', description: 'The transaction reference.' } },
          required: ['reference'],
        },
      },
      run: (ctx, args) => this.findTransaction(ctx, parseInput(ReferenceInput, args)),
    },
    {
      label: 'Preparing your transfer',
      definition: {
        name: 'prepare_transfer',
        description:
          'Show the customer a card to confirm a transfer to another AuroraLabs account. It does NOT ' +
          'send money: nothing happens unless they press Confirm. Use it only when they asked to send ' +
          'money and gave both the account number and the amount.',
        input_schema: {
          type: 'object',
          properties: {
            account_number: { type: 'string', description: "The recipient's 10-digit account number." },
            amount_naira: { type: 'integer', description: 'Whole naira.' },
          },
          required: ['account_number', 'amount_naira'],
        },
      },
      mutating: true, // one card per identical request
      run: (ctx, args) => this.prepareTransfer(ctx, parseInput(TransferInput, args)),
    },
    {
      label: 'Checking savings and loans',
      definition: {
        name: 'get_savings_and_loans',
        description:
          'The savings and loan packages with their current rates and lock rules, and this ' +
          "customer's own savings plans, loans and borrowing limits. The only source for these facts.",
        input_schema: { type: 'object', properties: {} },
      },
      run: (ctx) => this.savingsAndLoans(ctx),
    },
    {
      label: 'Setting up the savings game',
      definition: {
        name: 'play_savings_game',
        description:
          'Put the Savings Quest game on screen: a short game that works out which savings package ' +
          'suits the customer. Use it whenever they ask about saving, which plan to choose or how to ' +
          'save better, unless they only want a figure from their own plans. The game asks its own ' +
          'questions and shows the result, so do not ask them yourself or recommend before they play.',
        input_schema: { type: 'object', properties: {} },
      },
      mutating: true, // one game per turn
      run: async () => ({
        game: { questions: quizQuestions() },
        rows: [{ status: 'The game is on screen. Invite them to play in one short sentence; do not list the questions.' }],
      }),
    },
    {
      label: 'Checking your requests',
      definition: {
        name: 'get_my_requests',
        description: 'The complaints and questions this customer has passed to support, with status and latest staff update.',
        input_schema: { type: 'object', properties: {} },
      },
      run: (ctx) => this.requests(ctx),
    },
    {
      label: 'Passing this to support',
      mutating: true,
      definition: {
        name: 'escalate_to_human',
        description:
          'Record a complaint or question for staff to review. Use it ONLY when the customer has asked to ' +
          'report something, or has said yes to your offer in a later message. Never in the same turn as ' +
          'the offer. It notifies nobody.',
        input_schema: {
          type: 'object',
          properties: {
            question: { type: 'string', description: 'What the customer needs, in full.' },
            category: { type: 'string', enum: [...CATEGORIES] },
            transaction_reference: { type: 'string', description: 'If it is about one transaction.' },
            contact: { type: 'string', description: 'Phone or email, only if the customer gave it.' },
          },
          required: ['question'],
        },
      },
      run: (ctx, args) => this.escalate(ctx, parseInput(EscalateInput, args)),
    },
  ];

  private async searchKnowledge({ query }: SearchInput): Promise<object[]> {
    try {
      const passages = await this.knowledge.search(query);
      return passages.length ? passages : [{ content: 'Nothing relevant was found in the knowledge base.' }];
    } catch (err) {
      new Logger(ToolCatalog.name).error(`knowledge search failed: ${redactForLog((err as Error).message)}`);
      return [{ error: 'Knowledge base search failed. Say so; do not answer from memory.' }];
    }
  }

  private async wallet({ userId }: ToolContext): Promise<WalletEntity> {
    const wallet = await this.walletRepo.findOne({ where: { userId }, relations: { user: true } });
    if (!wallet) throw new Error(`no wallet for user ${userId}`);
    return wallet;
  }

  private async accountSummary(ctx: ToolContext): Promise<object[]> {
    const wallet = await this.wallet(ctx);
    return [{
      account_number: wallet.user.accountNumber,
      balance: naira(wallet.balance),
      currency: wallet.currency,
      opened: lagosTime(wallet.createdAt),
    }];
  }

  /** The customer's own transactions in a period. Every transaction query starts here. */
  private async ownTransactions(
    ctx: ToolContext,
    period: PeriodInput,
  ): Promise<SelectQueryBuilder<TransactionEntity>> {
    const { id } = await this.wallet(ctx);
    const query = this.txnRepo.createQueryBuilder('t').where('t.walletId = :walletId', { walletId: id });
    if (period.from_date) query.andWhere('t.createdAt >= :from', { from: lagosDay(period.from_date) });
    if (period.to_date) query.andWhere('t.createdAt <= :to', { to: lagosDay(period.to_date, true) });
    return query;
  }

  private async transactions(ctx: ToolContext, input: TransactionsInput): Promise<object[]> {
    const query = await this.ownTransactions(ctx, input);
    if (input.type) query.andWhere('t.type = :type', { type: input.type });
    if (input.min_amount_naira !== undefined) {
      query.andWhere('t.amount >= :min', { min: Math.round(input.min_amount_naira * 100) });
    }
    if (input.counterparty_account) {
      query.andWhere('t.counterpartyAccount = :other', { other: input.counterparty_account });
    }
    const [rows, total] = await query
      .orderBy('t.createdAt', 'DESC')
      .addOrderBy('t.id', 'DESC')
      .take(input.limit ?? 10)
      .getManyAndCount();
    if (!rows.length) return [];
    return [
      { matching: total, shown: rows.length },
      ...rows.map((t) => this.describe(t)),
    ];
  }

  private async findTransaction(ctx: ToolContext, { reference }: ReferenceInput): Promise<object[]> {
    const query = await this.ownTransactions(ctx, {});
    const txn = await query.andWhere('t.reference = :reference', { reference }).getOne();
    return [txn ? { found: true, ...this.describe(txn) } : { found: false, reference }];
  }

  private describe(t: TransactionEntity) {
    return {
      date: lagosTime(t.createdAt),
      type: t.type,
      amount: naira(t.amount),
      balance_after: naira(t.balanceAfter),
      description: t.description,
      counterparty_account: t.counterpartyAccount,
      reference: t.reference,
    };
  }

  private async prepareTransfer(ctx: ToolContext, input: TransferInput): Promise<ToolOutput> {
    const wallet = await this.wallet(ctx);
    const user = await this.usersService.findByAccountNumber(input.account_number);
    if (!user) throw new ToolInputError('there is no account with that number');
    if (user.id === ctx.userId) throw new ToolInputError('that is the customer\'s own account');
    const kobo = input.amount_naira * 100;
    if (Number(wallet.balance) < kobo) {
      throw new ToolInputError(`the balance is ${naira(wallet.balance)}, less than ${naira(kobo)}`);
    }
    const transfer = {
      recipient: user.accountNumber,
      recipientEmail: maskEmail(user.email),
      amount: input.amount_naira,
      amountFormatted: naira(kobo),
    };
    return {
      transfer,
      rows: [{ ...transfer, status: 'NOT SENT. A confirmation card is on screen; the customer must press Confirm.' }],
    };
  }

  private async savingsAndLoans({ userId }: ToolContext): Promise<object[]> {
    const [products, plans, offers, loans] = await Promise.all([
      this.savings.products(), this.savings.plans(userId), this.loans.products(userId), this.loans.loans(userId),
    ]);
    const percent = (bps: number) => `${bps / 100}%`;
    return [
      ...products.map((p) => ({
        savings_package: p.name, rate: `${percent(p.annualRateBps)} a year`, lock: p.description,
        minimum: naira(p.minAmount),
      })),
      ...offers.map((o) => ({
        loan_package: o.name, rate: `${percent(o.monthlyRateBps)} a month`, days: o.termDays, rules: o.description,
        you_can_borrow_up_to: o.limit ? naira(o.limit) : 'not eligible now', why: o.reason,
      })),
      ...plans.filter((p) => p.status === 'active').map((p) => ({
        your_savings_plan: p.name, package: p.productName, balance: naira(p.balance),
        interest_earned_so_far: naira(p.interest), state: p.message,
      })),
      ...loans.slice(0, 5).map((l) => ({
        your_loan: l.productName, status: l.status, borrowed: naira(l.principal), still_owed: naira(l.owed),
        due: lagosTime(l.dueAt), overdue: l.overdue,
      })),
    ];
  }

  private async requests(ctx: ToolContext): Promise<object[]> {
    const rows = await this.escalationRepo.find({
      where: { userId: ctx.userId },
      order: { createdAt: 'DESC' },
      take: 20,
    });
    const updates = rows.length
      ? await this.escalationRepo.manager.find(EscalationUpdateEntity, {
          where: { escalationId: In(rows.map((r) => r.id)) },
          order: { id: 'ASC' },
        })
      : [];
    const latest = new Map(updates.map((u) => [u.escalationId, u.note]));
    return rows.map((r) => ({
      reference: r.id.slice(0, 8),
      latest_staff_update: latest.get(r.id) ?? 'none yet',
      category: r.category,
      status: r.status,
      raised: lagosTime(r.createdAt),
      about: r.question,
      transaction_reference: r.transactionReference,
    }));
  }

  private async summary(ctx: ToolContext, period: PeriodInput): Promise<object[]> {
    const query = await this.ownTransactions(ctx, period);
    const groups: { type: string; count: string; total: string; largest: string }[] = await query
      .select('t.type', 'type')
      .addSelect('COUNT(*)', 'count')
      .addSelect('SUM(t.amount)', 'total')
      .addSelect('MAX(t.amount)', 'largest')
      .groupBy('t.type')
      .getRawMany();
    const side = (type: string) => {
      const group = groups.find((g) => g.type === type);
      return {
        count: Number(group?.count ?? 0),
        total: naira(group?.total ?? 0),
        largest: naira(group?.largest ?? 0),
      };
    };
    return [{
      from_date: period.from_date ?? 'account opening',
      to_date: period.to_date ?? 'now',
      money_in: side('credit'),
      money_out: side('debit'),
    }];
  }

  private async verifyRecipient({ account_number }: RecipientInput): Promise<object[]> {
    const user = await this.usersService.findByAccountNumber(account_number);
    if (!user) return [{ found: false, account_number }];
    return [{ found: true, account_number, email: maskEmail(user.email) }];
  }

  private async escalate(ctx: ToolContext, input: EscalateInput): Promise<object[]> {
    // Saved chats have contacts removed, so an earlier one reads as a placeholder.
    if (input.contact?.includes('removed]')) {
      throw new ToolInputError('that contact was removed from the saved chat; ask for it again');
    }
    const record = await this.escalationRepo.save(
      this.escalationRepo.create({
        userId: ctx.userId,
        threadId: ctx.threadId ?? null,
        category: input.category ?? 'other',
        transactionReference: input.transaction_reference ?? '',
        question: redactSecrets(input.question),
        contact: input.contact ?? '',
      }),
    );
    return [{ recorded: true, reference: record.id.slice(0, 8), note: 'Recorded only. Nobody is notified: do not say anyone will follow up, reply or is working on it.' }];
  }
}
