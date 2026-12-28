# AuroraLabs
<img width="1919" height="930" alt="image" src="https://github.com/user-attachments/assets/dd648fdf-ad1c-4b9a-9025-dba3df017ed9" />
<img width="1920" height="933" alt="image" src="https://github.com/user-attachments/assets/f571def3-8a5c-40c1-b9ee-a890f31ba5ba" />

A banking wallet application with a built-in customer care assistant. Customers can hold a naira balance, send money to other AuroraLabs accounts, review their history, and chat with an assistant that knows their account.

| Part | Built with |
|---|---|
| Backend (`backend/`) | NestJS 10, TypeORM, PostgreSQL 17 with pgvector, JWT |
| Frontend (`frontend/`) | React 18, Vite, Tailwind CSS, React Query, Zustand |
| Assistant | Claude, through the Anthropic TypeScript SDK |
| Knowledge base | pgvector and full-text search; embeddings from OpenAI |

> **Not ready for real money.** See [Before production](#before-production).

## Quick start

You need Node.js 20 or later, Docker (for Postgres), an Anthropic API key and an OpenAI API key (for embeddings).

**1. Database**

```bash
docker compose up -d db
```

**2. Backend**, on http://localhost:3000/api

```bash
cd backend
npm install
cp .env.example .env      # set DB_PASS=password, JWT_SECRET, ANTHROPIC_API_KEY, OPENAI_API_KEY
npm run migration:run
npm run seed              # demo customers and the knowledge base
npm run start:dev
```

**3. Frontend**, on http://localhost:5173, in a second terminal

```bash
cd frontend
npm install
cp .env.example .env
npm run dev
```

Sign in as `ada@demo.auroralabs.test` with password `Password123!`, or register your own account, then open the chat icon in the bottom-right corner.

Only the `db` service of `docker-compose.yml` works today: there is no `backend/Dockerfile`, so `docker compose up --build` fails.

## Configuration

`backend/.env` (never commit it):

| Variable | Default | Purpose |
|---|---|---|
| `DB_HOST`, `DB_PORT` | `localhost`, `5434` | Postgres address |
| `DB_USER`, `DB_PASS`, `DB_NAME` | `postgres`, empty, `banking_db` | Postgres login. The Docker database uses password `password` |
| `JWT_SECRET` | an insecure built-in value | Signs logins. Always set it: `openssl rand -hex 32` |
| `JWT_EXPIRES_IN` | `7d` | How long a login lasts |
| `PORT` | `3000` | API port |
| `ANTHROPIC_API_KEY` | none | Needed for the chat. The rest of the API works without it |
| `CLAUDE_MODEL` | `claude-opus-5-6` | Model the assistant uses |
| `CLAUDE_FALLBACKS` | `true` | Retry a declined request on another model, where the model supports it |
| `CHAT_RATE_LIMIT` | `20` | Chat messages per customer per minute |
| `OPENAI_API_KEY` | none | Embeddings for the knowledge base |
| `EMBEDDING_MODEL`, `EMBEDDING_DIMENSION` | `text-embedding-3-small`, `512` | The dimension is fixed when the tables are created |
| `EMBEDDING_API_KEY`, `EMBEDDING_BASE_URL` | none | Use another OpenAI-compatible embedding server |
| `RETRIEVAL_TOP_K`, `ENABLE_HYBRID_SEARCH` | `5`, `true` | Passages returned; combine meaning and keyword search |
| `KNOWLEDGE_ADMIN_KEY` | none | Staff key for the document and complaint routes, which are off without it |
| `MAX_UPLOAD_SIZE_MB` | `10` | Largest document upload |
| `PAYSTACK_SECRET`, `FLUTTERWAVE_SECRET_HASH` | none | Verify payment webhooks. While empty, nothing is verified |

`frontend/.env`: `VITE_API_URL` (default `http://localhost:3000/api`).

## Seed data

| Command (in `backend/`) | Loads |
|---|---|
| `npm run seed:demo` | Five customers with wallets, two months of deposits and transfers, complaints in each state with their conversations |
| `npm run seed:savings` | The four savings and four loan packages, and example plans for demo customers who have none. It deletes nothing |
| `npm run seed:knowledge` | The documents in `backend/knowledge/` |
| `npm run seed` | All of them |

The demo customers are `ada`, `bola`, `chidi`, `dayo` and `efe` `@demo.auroralabs.test`, all with password `Password123!`; `efe` has no history. Running `seed:demo` again resets these five customers' data (their sign-ins stay valid) and leaves other accounts alone, though transfers you made to or from real accounts stay in those accounts' history. It refuses to run when `NODE_ENV=production` or the database is not local.

## Savings and loans

Run `npm run migration:run` and then `npm run seed:savings` once. The packages, rates and limits are **example values**; change them in `backend/src/savings/products.ts` and `backend/src/loans/products.ts`, then seed again.

| Savings | Rate a year | Lock |
| --- | --- | --- |
| Flex | 8% | None |
| Target | 10% | Until the goal or its date. Breaking early costs 1% and the interest |
| Fixed | 15% | 90, 180 or 365 days. No top-ups, no early exit |
| Emergency | 9% | A withdrawal is released 24 hours after it is asked for |

| Loan | Rate a month | Days | Lock | Limit |
| --- | --- | --- | --- | --- |
| Flex | 3% | 30 | None; interest only for days owed | ₦100,000, and half the money received in 90 days |
| Target | 2.5% | 90 | Target Savings held until repaid | 1.5 × that plan, up to ₦500,000 |
| Fixed | 1.5% | 180 | Fixed Savings held until repaid; six instalments | 80% of that plan, up to ₦1,000,000 |
| Emergency | 4% | 30 | One repayment, then a 7 day wait | ₦30,000, and half the money received in 90 days |

A customer can have one unrepaid loan at a time. Interest is simple interest, paid on savings when a plan is emptied. Nothing is collected automatically: an overdue loan is only marked overdue and blocks new borrowing.

**Savings Quest.** When a customer asks the chat about saving, it shows a five-question game and suggests a package (also on the Savings page). The scoring is in `backend/src/savings/quiz.ts`, not decided by the model. The chat can read savings and loans but cannot open, withdraw, borrow or repay.

## Customer care assistant

The assistant answers as the signed-in customer's support agent. Conversations are saved, so a customer can close the chat and continue later.

**It can:**
- report the balance, search transactions and total money in and out
- trace a payment by its reference
- check that a recipient account exists
- prepare a transfer
- log a complaint and report its status
- answer how-to and policy questions from the knowledge base

**It cannot** move money by itself. For a transfer it shows a card, and only the customer pressing **Confirm** calls `POST /api/wallet/transfer`. It also cannot reverse payments, freeze accounts, reset passwords or manage cards; it offers to log a request.

The smallest models follow instructions less reliably. In testing, `claude-haiku-4-5` sometimes logged a request before the customer agreed; `claude-opus-5-6` did not.

### How it works

```
chat widget -> POST /api/assistant/chat/stream -> agent loop -> Claude
                                                     |
                                                     v
                                          tools, run as the JWT user
```

The model never chooses whose data a tool reads: the user ID comes from the login token, not from tool input. Card numbers, BVN/NIN, PINs and passwords are removed by pattern before a message reaches the model or the database.

| Code | What it holds |
|---|---|
| `backend/src/assistant/tools/` | The tools (`catalog.ts`) and their input validation (`inputs.ts`) |
| `backend/src/assistant/prompts.ts` | How the assistant behaves |
| `backend/src/assistant/agent.service.ts` | The model and tool loop |
| `frontend/src/components/chat/` | The chat icon, panel and transfer card |

To add a tool, add an entry to `catalog.ts` and its input model to `inputs.ts`.

## Knowledge base

The assistant answers questions about the app, processes and policies only from these documents. Anything not in them, such as fees or interest rates, it says it does not know.

- Put `.md`, `.txt`, `.csv`, `.json` or `.pdf` files in `backend/knowledge/` and run `npm run seed:knowledge`. Running it again replaces each file's earlier copy.
- Or upload while the app runs, with the header `x-admin-key: <KNOWLEDGE_ADMIN_KEY>`:

```bash
curl -H "x-admin-key: $KNOWLEDGE_ADMIN_KEY" -F file=@fees.pdf http://localhost:3000/api/knowledge/file
```

| Method | Path | Purpose |
|---|---|---|
| POST | `/api/knowledge/file` | Upload a document (form field `file`) |
| POST | `/api/knowledge/text` | Add `{ title, text }` |
| POST | `/api/knowledge/search` | Show the passages a `{ query }` finds |
| GET | `/api/knowledge/documents` | List documents |
| DELETE | `/api/knowledge/documents/:id` | Delete a document |

The starter document, `aurora-labs-help.md`, describes only what the app does. Add your real fees and policies.

## Complaints

The **Complaints** tab shows each complaint the customer has raised: its status (received, being worked on, resolved), what staff last said about it, the history of updates and the conversation it came from.

There is no staff screen yet. Staff post progress with the staff key; the note is shown to the customer as written.

```bash
curl -H "x-admin-key: $KNOWLEDGE_ADMIN_KEY" http://localhost:3000/api/staff/complaints

curl -H "x-admin-key: $KNOWLEDGE_ADMIN_KEY" -H "Content-Type: application/json" \
  -d '{"status":"in_progress","note":"We are reviewing the transfer."}' \
  http://localhost:3000/api/staff/complaints/<id>/updates
```

`status` is `open`, `in_progress` or `resolved`. Customers read theirs at `GET /api/complaints` and `GET /api/complaints/:id`.

## API

All paths start with `/api`. Everything except register, login and webhooks needs `Authorization: Bearer <token>`.

| Method | Path | Purpose |
|---|---|---|
| POST | `/auth/register` | Create a customer and wallet (password of 6+ characters) |
| POST | `/auth/login` | Get a token |
| GET | `/wallet` | Balance and account number |
| POST | `/wallet/deposit` | `{ amount }` in whole naira |
| POST | `/wallet/transfer` | `{ recipient, amount }`; recipient is an account number or email |
| GET | `/wallet/lookup?recipient=` | Find a recipient |
| GET | `/transactions?page=&limit=` | Transaction history |
| POST | `/webhook/:provider` | Deposits from `paystack`, `flutterwave` or `mock` |
| POST | `/assistant/chat/stream` | Send a message; reply streams as server-sent events |
| POST | `/assistant/chat` | Send a message; reply is `{ threadId, answer, questions, transfers }` |
| GET | `/assistant/threads` | List conversations |
| GET | `/assistant/threads/:id` | One conversation |
| DELETE | `/assistant/threads/:id` | Delete a conversation |
| GET | `/assistant/escalations` | The customer's complaints |

Chat body: `{ "message": "...", "threadId": "optional uuid" }`. Stream events: `thread`, `step`, `token`, `question`, `transfer`, `error`, `done`.

`postman_collection.json` covers the sign-in, wallet and webhook routes, not the assistant routes.

## Database

Amounts are stored in kobo as `bigint`.

| Table | Holds |
|---|---|
| `users` | Email, password hash (bcrypt), 10-digit account number |
| `wallets` | One per user: balance and currency |
| `transactions` | Credits and debits, with reference, balance afterwards and counterparty |
| `chat_threads`, `chat_messages` | Saved conversations |
| `escalations`, `escalation_updates` | Complaints, the conversation each came from, and staff progress notes |
| `documents`, `chunks` | The knowledge base: text passages with their embeddings |

```bash
npm run migration:run      # apply
npm run migration:revert   # undo the last one
```

Only the migrations change the schema; the app does not synchronise it.

## Concurrency

Balances use a compare-and-swap update (`WHERE balance = :expected`) and retry if another request changed the balance first. A transfer debits, credits and writes both history rows in one database transaction, and retries if two opposite transfers deadlock. A deposit updates the balance and writes its history row separately.

## Tests

```bash
cd backend && npm test
```

The tests cover the agent loop, tool input validation and redaction. They use a scripted model and need no database or API key.

## Before production

- **`POST /wallet/deposit` creates money.** Any signed-in customer can credit their own wallet with any amount.
- **Webhooks are open.** `/webhook/mock` needs no login or signature and can credit any account. The Paystack and Flutterwave routes accept anything while their secrets are empty.
- **`JWT_SECRET` has a public fallback**, so an unset secret allows forged logins. `docker-compose.yml` hardcodes that value too.
- **Complaints have no staff screen.** Staff update them through the API with a single shared key, so updates do not record who made them.
- **Customer data leaves your servers.** Chat messages and tool results, including balances and transactions, go to Anthropic. Knowledge-base search queries and documents go to OpenAI. Check this against your data protection duties.
- **Some dashboard items are placeholders**, such as the virtual bank account and linked bank accounts.
