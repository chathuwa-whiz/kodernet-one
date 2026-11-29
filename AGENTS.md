<!-- BEGIN:nextjs-agent-rules -->

## This is NOT the Next.js you know

This version has breaking changes — APIs, conventions, and file structure may all differ from your training data. Read the relevant guide in `node_modules/next/dist/docs/` (resolved from this file's directory; in monorepos the `next` package may not be visible from the repo root) before writing any code. Heed deprecation notices.

This block is written and re-added by `next dev` — verify at `node_modules/next/dist/server/lib/generate-agent-files.js`. Removing it from a diff only re-creates the uncommitted change; committing it with your work keeps the tree clean.

<!-- END:nextjs-agent-rules -->

# Kodernet One — repository instructions

## 1. Mission and scope

Kodernet One is the internal operating platform of Kodernet, a Sri Lankan software and POS solutions startup. Build a real, maintainable company management system, not a collection of unrelated CRUD demos. It must support the company's software, hardware, service and custom POS package sales, customer lifecycle, people, marketing, inventory, finance and support. Finance Management is an integrated business module that includes financial reconciliation.

The project is also a learning opportunity: explain significant implementation choices and tradeoffs briefly, build complete vertical slices, and avoid needless abstractions. Prefer a modular monolith. The previous .NET/SQL Server/Vite plan is superseded; retain the business requirements, not its technology-specific design.

Repository: `chathuwa-whiz/kodernet-one`. The architecture whiteboard is a historical business-design reference: https://www.tldraw.com/f/q_21_L3A-xXxj6AOAuLnU . Its .NET and SQL Server labels are obsolete. Repository code and current explicit requirements take precedence over historical diagrams.

## 2. Verified baseline (2026-11-30)

- Next.js 16.4.6 App Router, React 19.3.0, strict TypeScript, npm and `package-lock.json`.
- Tailwind CSS 4.3.3 through `@tailwindcss/turbopack`, shadcn/ui `base-luma`, Base UI (`@base-ui/react`), Lucide, `cn`, `class-variance-authority` and CSS theme tokens in `src/app/globals.css`, with light and dark theme support.
- PostgreSQL 17 in `compose.yaml`, bound locally to `127.0.0.1:5432`, database `kodernet_one`, named persistent volume. Prisma's local guide requires PostgreSQL 15+.
- Prisma 8 contract-first runtime: manifest ranges `@prisma/orm-postgres ^8.0.0-rc.25`, `prisma ^8.0.0-rc.36`, `@prisma/cli-engine ^0.10.4`. Legacy `@prisma/client` and `@prisma/adapter-pg` 7.x are also present in manifests but are not the active database runtime. Check actual lockfile/installed versions; do not silently switch ORM generations or upgrade prereleases.
- `next.config.ts` enables `cacheComponents` and `partialPrefetching`; wrap dynamic Server Component trees calling `connection()`/`cookies()`/`searchParams` in `<Suspense>` and return `Cache-Control: no-store` on uncached API routes.
- `src/prisma/contract.prisma` currently defines:
  - Workforce identity & authorization models: `User`, `ExternalIdentity`, `Department`, `Employee`, `Role`, `Permission`, `RolePermission`, `UserRole`, `Session`, `SignInAttempt`, `AuditLog`.
  - Native POS Licensing & Devices models: `PosLicense`, `PosInstallation`, `PosInstallationStats`, `PosDeviceUser`, `PosDeviceBranch`, `PosDailyStat`, `PosRemoteLog`, `PosDeviceCommand`.
  - Finance observed-funds models: `FinanceAccount`, `FinanceStatementImport`, `FinanceStatementLine`, `FinanceBankTransaction`, `FinanceTransactionReview` (text enums `FinanceAccountKind`, `FinanceDirection`, `FinanceReviewStatus`, `FinanceLineOutcome`).
  - Sales pipeline models: `SalesLead`, `SalesLeadEvent`, `SalesQuotation`, `SalesQuotationLine`, `SalesQuotationEvent`, `SalesOrder`, `SalesOrderLine` (text enums `SalesLeadSource`, `SalesLeadStage`, `SalesLeadEventKind`, `SalesQuotationStatus`, `SalesLineKind`, `SalesOrderStatus`). Money is `Decimal(18,2)` with CHECK constraints for totals, line maths, independent approver and order cancellation; `SalesOrder.quotationId` is unique so one quotation yields at most one order.
  - Receivables models (Finance-owned): `FinanceInvoice`, `FinanceInvoiceLine`, `FinancePaymentClaim`, `FinanceAllocation` (text enums `FinanceInvoiceStatus`, `FinanceClaimMethod`, `FinanceClaimStatus`). A partial unique index allows one non-void invoice per `SalesOrder`; CHECKs enforce invoice totals/due date/void fields, claim decision fields, and that a verified claim's decider is not its claimant.
  - Product catalogue models: `Product`, `ProductPrice`, `ProductBundleItem` (text enums `ProductKind`, `ProductStatus`), plus nullable `productId`, `sku`, and (on quote/order lines) `unitCost` links on `SalesQuotationLine`, `SalesOrderLine`, and `FinanceInvoiceLine`.
  - CRM / Customer 360 models: `Customer`, `CustomerContact` (`CustomerStatus`), partial unique index `customer_one_primary_contact`, nullable `customerId` FKs on `SalesLead` and `PosLicense`, and `'customer_linked'` on `SalesLeadEventKind`.
  - Finance Expenses models: `FinanceExpense`, `FinanceExpenseAllocation` (text enums `FinanceExpenseCategory`, `FinanceExpenseStatus`), DB CHECK `finance_expense_independent` (`status <> 'approved' OR "decidedById" <> "submittedById"`), and outgoing bank-debit allocations against `FinanceBankTransaction`.
  - Support & Field Ops models: `SupportTicket`, `SupportTicketEvent`, `SupportInstallationJob`, `SupportWarranty` (text enums `SupportTicketStatus`, `SupportTicketPriority`, `SupportTicketCategory`, `SupportTicketEventKind`, `SupportInstallationStatus`, `SupportWarrantyStatus`), DB CHECK `support_ticket_resolved` (`resolved`/`closed` require `"resolvedAt"` and `"resolutionNote"`), DB CHECK `support_install_completed` (`completed` requires registered `PosInstallation` `"machineId"` and `"handoverNote"`), and partial unique index `support_warranty_active_serial` (at most one `active` warranty per `serialNumber`).
- Migration graph: `20261128T1722_baseline` -> `20261128T1723_add_user_phone` -> `20261128T1815_workforce_identity` -> `20261129T0816_licensing_and_devices` (`14c7879…`) -> `20261129T0927_finance_observed_funds` (`a5e02b8…`) -> `20261129T1015_sales_pipeline` (`bc9d06f…`) -> `20261129T1101_receivables_invoices_claims` (`350489b…`) -> `20261129T1127_product_catalogue` (`af28739…`) -> `20261129T1938_crm_and_expenses` (`d6900e28…`) -> `20261129T2015_support_and_field_ops` (head contract hash `95bb5d9eadd47447e3d7f2a18dba99e7d2c8eeeb6093c062e7bbfd9cb4f28695`, additive only). The local dev database `kodernet_one` is migrated to `95bb5d9e…` and the `db` ref matches it. Always verify target databases via `npx prisma migration status`.
- `GET /api/health/db` runs a bounded non-sensitive check (`db.orm.public.User.select('id').first()`) with `connection()` and `Cache-Control: no-store`.
- Google Cloud Identity OIDC (`openid-client` 6.9.1), protected App Router shell, RBAC (`/users`, `/roles`), the native **Licensing & Devices** module (`/licensing`, `/licensing/devices/[machineId]`, and 6 POS HTTP endpoints), **Finance Management** (`/finance`: source accounts, form-based statement entry, review/exception queue), **Receivables** (`/finance/receivables`, `/finance/invoices/[id]`: invoices from orders, payment claims, verification against bank credits), **Expenses / Outgoing Cashbook** (`/finance/expenses`, `/finance/expenses/[id]`: expense submission, independent approval, debit allocation/reversal), **Sales** (`/sales`: leads, follow-ups, quotations with discount approval, confirmed orders), **Product Catalog** (`/products`, `/products/[id]`: SKUs, append-only price/cost history, flat bundles, catalogue-linked quotations), **CRM / Customer 360** (`/customers`, `/customers/[id]`: canonical accounts, contacts, explicit lead conversion/linking, masked license/device view, unified 360 summary including Support summary when permitted), and **Support & Field Ops** (`/support`, `/support/tickets/[id]`, `/support/installations/[id]`: SLA tickets, installation handovers linked to `PosInstallation`, warranty registration with active serial uniqueness and voiding) are implemented. Planned business modules (`inventory`, `marketing`, `people`) have authenticated top-level overview pages without synthetic metrics.
- Automated verification infrastructure is active under `scripts/test-db.mjs` (`npm test`, `npm run test:migration`, `npm run test:e2e`) using ephemeral `kodernet_test_*` PostgreSQL databases, Node's test runner (`node --test`), and Playwright.

Reinspect the current tree, package scripts, contract and nearby files before each task; this baseline will age.

## 3. Development commands

Run from the repository root. Use npm and the existing lockfile. Do not substitute another package manager.

```sh
npm ci
# Configure local .env first (see .env.example).
docker compose up -d postgres
docker compose ps
npm run dev
npm run lint
npx tsc --noEmit
npm run build
npm test
npm run test:migration
# On Windows where Chromium headless binary is absent, pass Chrome channel:
# $env:PLAYWRIGHT_CHANNEL='chrome'; npm run test:e2e
```

Existing project and database scripts:

| Script | Actual command | Purpose |
| --- | --- | --- |
| `npm run db:generate` | `prisma contract emit` | Generate contract artifacts (`contract.json`, `contract.d.ts`) |
| `npm run db:init` | `prisma db init` | Initialize a new database only, following local docs |
| `npm run db:plan` | `prisma migration plan` | Plan reviewed migrations from the correct graph origin |
| `npm run db:migrate` | `prisma db migrate` | Apply reviewed migration path to an explicitly authorized database |
| `npm run identity:bootstrap` | `node --conditions=react-server --import tsx scripts/bootstrap.ts` | First-administrator enrollment and initial role/permission seed |
| `npm run identity:repair` | `node --conditions=react-server --import tsx scripts/repair-identity.ts` | Re-link administrator Google subject with audit trail |
| `npm test` | `node scripts/test-db.mjs integration` | Run `tests/identity.test.ts`, `tests/licensing.test.ts`, `tests/finance.test.ts`, `tests/sales.test.ts`, `tests/receivables.test.ts`, `tests/catalog.test.ts`, `tests/crm.test.ts`, `tests/expenses.test.ts` and `tests/support.test.ts` on isolated test DBs (`node scripts/test-db.mjs <suite>` runs one file) |
| `npm run test:migration` | `node scripts/test-db.mjs migration` | Replay incremental migrations & verify contract schema |
| `npm run test:e2e` | `node scripts/test-db.mjs browser` | Seed fixture DB and run Playwright E2E suite (`tests/browser/workspace.spec.ts`; run `npm run build` first so `next start` serves latest UI) |

Use `npx prisma migration status` and current CLI help/reference before choosing a migration operation. `npm ci` runs the existing `postinstall` (`prisma skills sync || exit 0`); check whether synchronization actually succeeded if relying on it. Inspect `package.json` before assuming additional scripts. Do not run a production migration, seed, deployment or destructive command without explicit authorization. Do not use `docker compose down -v` to troubleshoot.

Local `.env` (sanitized template committed at `.env.example`; `.gitignore` ignores `.env*` except `!.env.example`) requires:
- `POSTGRES_PASSWORD` and `DATABASE_URL` (URL-encoded connection string targeting `kodernet_one`)
- `APP_ORIGIN` (e.g. `http://localhost:3000`)
- `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`

Never commit real credentials or expose secrets through `NEXT_PUBLIC_*` or logs.

## 4. Prisma 8 — mandatory database workflow

Before any schema, runtime query or migration work, read `.agents/skills/prisma-8/SKILL.md`, `prisma-8.md` and the relevant installed/synchronized skill references (`references/contract.md`, `queries.md`, `queries-postgres.md`, `runtime.md`, `migrations.md`, `migration-model.md`, `migration-review.md` as appropriate). Verify skill version against the installed target and sync if mismatched. Prefer the project's exact installed documentation over prior Prisma knowledge.

- Author `src/prisma/contract.prisma` (starts with `// use prisma-8`). CLI configuration is `prisma.config.ts`; it imports `definePrismaConfig` from `@prisma/cli-engine` and target config from `@prisma/orm-postgres/config`.
- Use the existing `src/prisma/db.ts` runtime: `postgres` from `@prisma/orm-postgres/runtime`, `contractFromJson` and the generated typed contract. Import the shared `db` server-side via `@/prisma/db`. Verify connection lifecycle and hot reload behavior using runtime docs; do not instantiate database clients in every request.
- Current ORM example: `db.orm.public.User.where({ email }).first()`. Use typed ORM or SQL query builder per current docs. Do not assume `new PrismaClient()`, `prisma.user.findMany()`, `$transaction`, `schema.prisma`, `prisma generate` or `prisma migrate dev` APIs. Verify transaction, locking, decimal and raw-query syntax for this exact version.
- Change the source contract, emit artifacts, review generated contract diffs, plan migration from the correct ref, review operations and potential data loss, test on a disposable local/test database, then apply only to the intended authorized target. Commit `contract.json`, `contract.d.ts`, migration packages, snapshots and relevant refs together. Never hand-edit generated artifacts or rewrite already-applied migrations to hide drift.
- Do not reset/drop databases, bypass marker/policy checks, use `--permit-policy-change` to force a migration, or blindly plan from `@empty` when migration history exists. Use documented migration reconciliation paths; use data transforms for data migrations per local instructions.
- Use actual database constraints for unique identifiers, foreign keys, checks and invariants; validate concurrency-sensitive changes within transactions. Index actual query patterns; avoid N+1, unbounded table reads and unsafe SQL interpolation. Use parameterized queries. Explicitly design deletion behavior, backfills and indexes. Prefer additive compatible changes.
- Monetary values use PostgreSQL `NUMERIC`/`DECIMAL` with explicit precision, scale, currency and rounding policy; verify codec support. Do not use JS floating-point arithmetic for financial amounts. Serialize exact amounts safely (e.g., decimal strings). Store timestamps consistently in UTC and render business dates in `Asia/Colombo` when appropriate; distinguish calendar dates from instants.

## 5. Application architecture and organization

Current paths:

```text
src/
  app/
    (auth)/                     # /sign-in and /access-denied UI
    (dashboard)/                # Protected shell routes (all top-level URLs):
      dashboard/                # Control center & live workspace readiness
      users/, roles/            # Workforce directory & permission matrix
      licensing/                # Licensing & Devices console + /licensing/devices/[machineId]
      finance/                  # Observed funds: source accounts, statement entry form, review queue
        receivables/, invoices/[id]/   # Receivables list + claims queue; invoice detail with payment claims
        expenses/, expenses/[id]/      # Expenses / outgoing cashbook + approval + debit matching
      sales/                    # Pipeline workspace + leads/[id], quotations/new, quotations/[id](/edit), orders/[id]
      products/                 # Catalogue workspace + products/[id] (SKUs, price history, bundles)
      customers/                # CRM Customer 360 + customers/[id] (contacts, leads, orders/invoices, licenses, support)
      support/                  # Support & Field Ops workspace + tickets/[id], installations/[id]
      inventory/, marketing/, people/
    api/
      auth/google/{start,callback}/, auth/logout/, health/db/
      register/, activate/, validate/, heartbeat/, commands/ack/, logs/   # POS wire protocol
  components/
    administration/             # Users control center UI
    dashboard/                  # Control center, readiness strip, Colombo formatters, activity
    licensing/                  # Licensing console, device detail, command composer, key inspector
    finance/                    # Finance workspace, statement/review/account forms, receivables & invoice detail, expenses UI (formatters re-export `@/lib/format`)
    sales/                      # Pipeline workspace, lead/quotation/order detail, quotation editor, action dialogs
    products/                   # Catalogue workspace, product detail, SKU/price/bundle forms
    customers/                  # CRM Customer 360 list, detail, contacts/lead/license forms
    support/                    # Support workspace, ticket/installation detail, forms, diagnostics & shared SupportSummaryPanel
    shared/                     # action-dialog.tsx: ActionDialog, Field, Hidden used by module forms
    shell/                      # Unified Workspace sidebar, AppSwitcher, CommandPalette, theme toggle
    workspace/                  # System icons & shared SystemModuleOverview scaffold
    ui/                         # shadcn base-luma / @base-ui/react primitives
  modules/
    identity/                   # Implemented: OIDC auth, sessions, RBAC, audit, bootstrap/repair
    licensing/                  # Implemented: keygen, POS protocol handlers, licensing service & actions
    finance/                    # Implemented: exact money, form-based statement entry (statement.ts), review workflow; receivables.ts; expenses.ts (outgoing cashbook), expenses-types.ts, expenses-actions.ts
    sales/                      # Implemented (first slice): types/pricing (client-safe), service, quotation-service, actions
    catalog/                    # Implemented (first slice): types (client-safe), service, actions
    crm/                        # Implemented (first slice): types (client-safe), service, actions
    support/                    # Implemented (first slice): types (client-safe SLA/calendar math & state machines), service, actions
    workspace/                  # Ecosystem system definitions & role access mapping
    # Planned business modules (not yet implemented):
    # inventory/, marketing/, people/
  lib/                          # Shared helpers: money.ts (exact cents), format.ts (LKR, Asia/Colombo dates)
  prisma/                       # Existing Prisma 8 contract & runtime (db.ts)
scripts/                        # CLI bootstrap, identity repair, isolated Postgres test runner
tests/                          # identity, licensing, finance, sales, receivables, catalog, crm, expenses, support .test.ts, Playwright browser/ tests
migrations/                     # Contract snapshots and migration packages
public/                         # Static assets
```

Use the existing `@/*` alias to `src/*`. All workspace modules use clean top-level routes (`/dashboard`, `/users`, `/roles`, `/licensing`, `/customers`, `/sales`, `/products`, `/inventory`, `/marketing`, `/people`, `/finance`, `/support`) inside one unified navigation list — do not divide navigation into separate `Administration` vs `Connected systems` sections or re-introduce `?system=` query-param routing.

Within modules, separate validation/DTOs, use cases, domain rules and server-only persistence/adapters as complexity warrants. Use small cohesive functions; no mandatory empty layers or giant generic repository. Keep UI thin and business invariants independent of components. Reuse module services from Server Components, Server Actions and Route Handlers; never make an unnecessary HTTP call from the server to itself. Keep cross-module writes behind explicit use cases and transactional boundaries, not arbitrary mutations of another module's tables. Prefer explicit module interfaces and domain events/outbox where reliability requires them.

Server Components by default; use `'use client'` only for necessary interactivity. Mark sensitive modules server-only and ensure their imports never enter browser bundles. Use Route Handlers for external APIs, callbacks and integrations; use Server Actions where appropriate for internal form mutations, with the same authentication/authorization/validation as any HTTP endpoint. Consult installed Next.js docs for async request APIs, proxy conventions, cache boundaries and revalidation. Never cache personalized or permission-dependent data in shared caches. Do not rely on layout protection, proxy or hidden menus alone as an access-control boundary.

Prefer explicit typed input/output contracts, runtime validation at trust boundaries, bounded pagination/filtering, stable sorting, standard HTTP statuses, sanitized error responses and correlation IDs. Check compatibility before introducing libraries; do not add paid infrastructure or redundant frameworks without approval.

## 6. Google Cloud Identity and authorization (implemented baseline)

Company-managed `@kodernet.com` Google Cloud Identity accounts power workforce sign-in (`openid-client` 6.9.1), with the free tier as the cost target. Google Cloud Identity is the authentication provider, not an application role database or Gmail hosting service. Do not add password-based login, public signup, a paid identity service, or a second provider unless requested.

- OAuth / OIDC implementation (`src/modules/identity/google.ts`, `src/app/api/auth/google/*`): authorization code flow requesting `openid`, `email`, `profile`, single-use database-backed `SignInAttempt` (`state`, `nonce`, PKCE `verifier`), strict validation of issuer, audience, expiration, nonce, verified email, and signed `hd = kodernet.com`. Never infer MFA status solely from having a Google login; enforce MFA in Google Workspace policy.
- Only explicitly approved, active employees linked by immutable provider `(issuer, subject)` in `ExternalIdentity` may obtain a session (`store.ts`). Bootstrap first admin via `npm run identity:bootstrap`; repair changed subjects safely via `npm run identity:repair`.
- Sessions (`Session` table) store SHA-256 hex digests of random 32-byte tokens in HttpOnly SameSite cookies (`sessionSeconds = 8h`). Updating access, role membership, or role permissions revokes affected active sessions in PostgreSQL immediately.
- Deny-by-default authorization (`src/modules/identity/policy.ts`, `store.ts`): `permissions` declares granular keys (`users.read`, `users.approve`, `users.suspend`, `roles.read`, `roles.assign`, `roles.manage`, `licensing.read`, `licensing.manage`, `devices.command`, `finance.read`, `finance.manage` (source accounts & expense submission/withdrawal/cancellation), `finance.import` (statement entry), `finance.review` (review/exception status, receivables claim verification & expense approval/debit allocation), `sales.read` (see every lead, quotation and order), `sales.manage` (create/edit leads, draft quotations, orders), `sales.approve` (approve discounts above the threshold; never the quotation's own creator), `products.read` (view catalogue & list prices), `products.manage` (create/edit SKUs, append price/cost history, manage bundles, view costs), `customers.read` (view CRM customer records, contacts & Customer 360 links), `customers.manage` (create/edit customers, manage contacts, convert leads, link/unlink leads & POS licenses), `support.read` (view tickets, installation jobs, warranties & Customer/Device Support summaries), `support.manage` (open/transition/assign/note tickets, schedule/start/complete/cancel installation jobs, register/link/void warranties)). Receivables reuse these: `sales.manage` issues invoices and records/withdraws payment claims, `finance.review` verifies/rejects/reverses claims (never verifies one it recorded itself), `finance.manage` voids invoices, and `finance.read` or `sales.read` opens an invoice. Expenses reuse `finance.manage` and `finance.review` (submitter cannot approve their own expense). Verified active holders of the `administrator` role receive all declared permissions automatically; all other roles require explicit `RolePermission` grants. Enforced server-side in every `requireEmployee(...)` page/RSC entry point and every transaction-scoped action/service (`authorize(...)`). All access and privilege mutations write to `AuditLog`.
- Suggested/seeded operational roles (`initialRoles` in `policy.ts`): `administrator`, `management`, `sales`, `marketing`, `finance`, `product`, `inventory`, `hr`, `support`, plus custom roles created through `/roles`. Never trust client-supplied role claims as authority.

Reference: https://developers.google.com/identity/openid-connect/openid-connect and https://support.google.com/cloud/answer/15549945 . The owner's Admin Console screenshot confirms access to administration, not that OAuth credentials, domain verification, MFA enforcement or the free subscription have been verified.

## 7. Business modules and invariants

| Module | Scope and essential rules |
| --- | --- |
| CRM / Customer 360 | Canonical Kodernet customer IDs (`CU-00001`), business/contact details, lead history, orders, invoices, licenses, devices and tickets. Separate prospect leads from established customers; do not match systems solely by names. **Implemented (slice 1)**: `Customer` (`active`/`inactive`), `CustomerContact` (partial unique index `customer_one_primary_contact` ensures at most one active primary contact; primary contact cannot be deactivated while primary), explicit lead conversion (`convertLeadToCustomer`, appends `customer_linked` lead event) and explicit lead/`PosLicense` link & unlink (audit-logged without PII or raw license keys), and unified Customer 360 view across contacts, leads, orders with invoice state/balance, masked POS licenses/devices, and gated Support summary (`support.read`). |
| Sales | Pipeline, assignments, follow-ups, quotations, approvals, orders, invoices, discounts, installments, targets and commissions. Snapshot accepted prices, costs, taxes and terms; prevent duplicate order creation and unauthorized discounts. **Implemented (slice 1)**: leads (`new`→`contacted`→`qualified`→`quotation`→`won`/`lost`; `quotation`/`won` are set only by quotation/order events, lost leads reopen), owner assignment, follow-up dates, append-only lead events; quotations (draft→pending_approval→sent→accepted/rejected/expired/cancelled) with free-text or catalogue-linked lines, discounts and server-side repricing (`pricing.ts`, shared with the editor preview); order creation from an accepted quotation is idempotent (unique `quotationId`) and snapshots customer and lines; orders are `confirmed` or `cancelled` with a reason. All mutations use `FOR UPDATE` plus a `version` check and write `AuditLog` without customer details. |
| Product management | Software editions, releases, hardware SKUs, services, warranties, suppliers, cost/price history and configurable bundles. Support custom POS packages. Keep product versions and historical quotes intact. **Implemented (slice 1)**: `Product` (`software`/`hardware`/`service`/`other`, `active`/`discontinued`, unique `sku`), append-only `ProductPrice` (`listPrice` + optional `cost` visible only to `products.manage`), flat `ProductBundleItem` sets (same currency, no nested bundles), and catalogue-linked lines on quotations/orders/invoices. |
| Inventory / procurement | Suppliers, purchase orders, receipts, stock movements, serialized hardware, reservations, fulfillment and returns. Reserve/allocate atomically; prevent negative stock and duplicate serial assignments. |
| Marketing | Online/offline campaigns, content and tasks, budgets, expenses, referrals, QR/UTM attribution, leads, conversion and ROI. Record attribution model; distinguish measured revenue from estimates; begin with manual imports rather than requiring paid APIs. |
| Employee / performance | Profiles, departments, tasks, attendance/leave, goals, work logs, role-specific metrics, reviews, incentives and appeals. Use transparent, quality-aware measures and human review; avoid covert monitoring or simplistic activity rankings. Restrict HR data. |
| Finance Management | Invoices/receivables, claimed payments, verified collections, statement entries, matching, exceptions, expenses, refunds and later journal entries. Separate observed funds from claims; preserve audit history. **Receivables implemented (slice 1)**: one live invoice per confirmed order, copied from the order and immutable (void with a reason; an order with a live invoice cannot be cancelled); payment claims (`submitted` → `verified`/`rejected`/`withdrawn`, verified → `reversed`) bounded by the invoice total; a claim is verified only by allocating it to one observed bank credit (`FinanceAllocation`: same currency, not an exception, unallocated balance covers it, one credit may fund several claims or invoices), by someone other than the claimant; amounts and states are derived (`unpaid`/`partial`/`paid`/`overdue`/`void`), only verified allocations reduce the balance; lock order order→claim→invoice→bank transaction. **Expenses / Outgoing Cashbook implemented (slice 1)**: categorized `FinanceExpense` submissions (`submitted` → `approved`/`rejected`/`withdrawn`, approved unpaid → `cancelled`) with DB-enforced independent approval (`decidedById <> submittedById`) and debit reconciliation (`FinanceExpenseAllocation`: matches `approved` expenses against same-currency non-exception `FinanceBankTransaction` rows where `direction = 'debit'`, supporting partial/split allocations and append-only reversals; lock order expense→bank transaction). |
| Licensing / devices | **Implemented natively**: POS key issuance (`BAKE-XXXX-XXXX-XXXX-XXXX`, masked in SSR/tables, audited on-demand reveal), race-safe activation & `legacy_machine_id` transfer, installment tracking (`6month`/`1year` with auto-upgrade to `lifetime`), unbind/deactivation/delete guards, heartbeat telemetry (`PosInstallationStats`, `PosDeviceUser`, `PosDeviceBranch`, `PosDailyStat`), 30-day remote logs, and atomic remote device commands (`lock`, `unlock`, `message`, `force_sync`, `request_logs`, `extend_trial`, `reset_trial`, `deactivate_license`). |
| Support / installation | Ticket assignment, installation jobs, warranty, service history, handover and device links. Define SLA and escalation policies, with permissions and audit. **Implemented (slice 1)**: `SupportTicket` (`TK-00001`, SLA hours `urgent`: 4h / `high`: 12h / `normal`: 24h / `low`: 72h, `SupportTicketEvent` append-only timeline, DB CHECK `support_ticket_resolved` requiring resolution note + timestamp before `resolved`/`closed`), `SupportInstallationJob` (`JOB-00001`, DB CHECK `support_install_completed` requiring linked registered `PosInstallation` `machineId` + handover sign-off before completion), `SupportWarranty` (`WT-00001`, UTC calendar `computeWarrantyEndDate` 1–120m with month-end clamping, partial unique index `support_warranty_active_serial` blocking duplicate active serial numbers, voidable to release serials), cross-customer FK consistency checks, masked license keys only, and `SupportSummaryPanel` embedded in Customer 360 & Device Console when `support.read` is held. |
| Executive reporting | Consistent metric definitions across departments, date/currency filters, operational vs financial metrics, and authorization-aware drilldowns. No fabricated dashboard figures presented as real. |

Use explicit state transitions and record actor, timestamp and reason. Do not let a UI button bypass a business state machine. A typical workflow is campaign/referral -> lead -> quotation -> accepted order -> stock reservation/invoice -> payment claim -> reconciliation/approval -> license provisioning -> installation -> ongoing support. Allow exceptions and partial fulfillment according to confirmed policy.

## 8. Finance Management and financial correctness

- Distinguish invoiced amount, amount due, payment claimed, money received/verified, amount allocated, and refunds/reversals. Do not use these interchangeably in reports.
- Record statement batches with payload hash, submission idempotency, and bank-account/source identifiers; use stable external transaction references when available. Do not automatically discard two distinct payments merely because amount/date match. Preserve original line records and normalize for matching. Bound entries per submission, validate rows strictly without rounding, and protect sensitive bank information.
- Support partial and multiple payments per invoice, one payment across invoices, and reviewed many-to-many reconciliation as needed. Allocation and matching balances must not exceed available amounts; enforce atomicity and retry safe serialization conflicts. Do not match currencies without an explicit FX policy.
- Exact deterministic matching first; ambiguous matches go into an exception queue. Record match method/evidence/confidence, approver, timestamps, and reversal history. Require independent approval for high-risk adjustments under confirmed policy. Never auto-approve uncertain matches or double count provider settlements and bank deposits.
- Use immutable posted financial records and compensating entries/reversals; draft records may be editable under policy. If double-entry accounting is introduced, require balanced journals and defined chart of accounts. Do not claim full statutory accounting/tax compliance before professional review.
- Receivables defaults (disclosed, reversible): one invoice per order for the full pre-tax order value, due in 14 days unless set (max 365); claims cap at the invoice total across submitted+verified; every claim needs bank evidence (cash/cheque/card claims are still verified against a bank credit); reversing a verified payment appends history and never deletes; no credit notes, partial invoicing or refunds yet.
- Test duplicate submissions, retries, concurrent allocations, partial payments, rounding, reversals, and unauthorized actions using synthetic data.

## 9. Integration boundaries — existing Kodernet systems

| System | Authoritative responsibility |
| --- | --- |
| Kodernet One / PostgreSQL | Kodernet company staff, authentication, RBAC, audit logs, native POS licensing (`PosLicense`, `PosInstallation`, telemetry, logs, remote commands), implemented CRM (`Customer`), sales, product catalog, finance (observed funds, receivables, expenses), and support (`SupportTicket`, `SupportInstallationJob`, `SupportWarranty`), plus planned inventory, marketing, and people modules. |
| Customer Kodernet POS (`D:\KODERNET\kodernet-pos2.0-techshop`) / Electron + SQLite | Each customer business's local shop operations, local sales, inventory, users and POS client sync agent. |
| Legacy standalone POS license server (`D:\KODERNET\pos-license-server`) | **Being retired (superseded)**. Functionalities are migrated natively into Kodernet One while keeping HTTP wire compatibility so deployed POS terminals work without client rewrites during cutover. |

Never merge Kodernet One's company database with customer shop SQLite databases. Customer telemetry stored in Kodernet One is diagnostic/operational telemetry only — keep it clearly separated from Kodernet revenue and financial ledgers. Do not embed secrets or copy external applications into this repo.

Implemented POS wire endpoints (backward-compatible CORS `*`, `Cache-Control: no-store`):
- `POST /api/register`: idempotent `PosInstallation` upsert (hardware specs, app version, trial start, IP).
- `POST /api/activate`: `FOR UPDATE` transactional key activation (`lifetime`, `6month` = 6 × 30d, `1year` = 12 × 30d), same-machine reinstall verification, `legacy_machine_id` transfer, `409 Conflict` duplicate guard, preserves prior activation/expiry terms when re-activating an unbound key after hardware replacement.
- `POST /api/validate`: checks `isActive`, machine binding (with `legacy_machine_id` migration), expiry, and remote lock state (`locked`, `lock_reason`).
- `POST /api/heartbeat`: ingests device health, customer telemetry snapshot, POS users/branches, and daily rollups inside an isolated block so lock status and up to 20 pending commands (`FOR UPDATE SKIP LOCKED`, `pending` -> `delivered`) are always returned even if malformed telemetry fails.
- `POST /api/commands/ack`: `(id, machineId)` ownership-checked acknowledgement transitioning commands to `'acked'` or `'failed'`.
- `POST /api/logs`: auto-upserts installation to tolerate out-of-order pushes, validates log levels, caps at 200 entries per batch, and prunes rows older than 30 days periodically.

Important licensing & finance invariants:
- `extendLicenseInstallment` (and any UI action extending installments) updates operational POS entitlement (`installmentsPaid` / `expiresAt` / `lifetime` conversion) with `FOR UPDATE` locking, concurrency checks, explicit operator verification reason, and `AuditLog` tracking. It is **not** a verified financial payment or ledger entry.
- Raw activation keys must never appear in SSR table payloads, URLs, or `AuditLog` text; authorized `licensing.manage` staff reveal keys explicitly on demand (`license.key_revealed` audit) or copy newly generated batches upon creation.
- Potentially disruptive remote device commands (`lock`, `unlock`, `reset_trial`, `deactivate_license`) require `devices.command` permission, explicit operator reason, confirmation, and audit logging.
- Operational cutover remaining: export/import any active production records from legacy `pos-license-server` and repoint the POS client license base URL / DNS before shutting down the legacy service. Select durable background jobs when later modules require outbound webhooks/reconciliation without assuming background loops survive serverless Next.js request lifetimes.

## 10. UI and UX standards

Use the existing shadcn Base Luma primitives and Tailwind theme tokens from `src/app/globals.css`. Build a coherent protected admin shell with sidebar, header, responsive navigation and consistent page layouts. Respect actual Kodernet branding/assets if supplied; do not invent a logo or brand palette. Prefer clean, information-dense business UI: restrained typography, meaningful whitespace, limited rounding, no gratuitous gradients or excessive badges/bold text. Use accessible color contrast, keyboard navigation, focus states, semantic labels, loading/empty/error states, confirmation for destructive actions, and responsive tables/forms. Support dark mode consistently when relevant.

Use real database-derived values; clearly label synthetic/demo data and never leave mock success flows pretending to persist. Format currency as LKR by default where appropriate, allow explicit currency fields, and display Sri Lankan business dates consistently. Use the existing `cn` and Lucide conventions. Keep components reusable but avoid premature component libraries.

## 11. Security, reliability and quality gates

- This repository was public at review time. Never commit secrets, real bank statements, customer records, license keys, sensitive telemetry or production dumps. Use synthetic fixtures. Evaluate repository visibility before adding internal-only operational material.
- Validate input and authorization server-side; guard IDOR, CSRF, XSS, injection, SSRF in integrations, open redirects, mass assignment, and sensitive data leakage. Rate-limit public/auth/import endpoints as needed. Do not trust a machine ID alone for sensitive device operations. Use TLS in production, scoped credentials and rotation.
- Prefer explicit transactions, unique idempotency keys, optimistic version fields or appropriate PostgreSQL row locks for concurrency. No SQL Server-specific `rowversion` assumptions. Document failure/retry semantics.
- Audit high-impact actions with actor, action, entity, timestamp, reason and correlation ID, excluding raw credentials/keys and unnecessary PII. Restrict access to audits; never silently delete financial or security history.
- Add unit tests for domain calculations/state transitions, integration tests against isolated PostgreSQL for constraints and concurrency, and end-to-end tests for key workflows/auth. Choose compatible test tooling when introducing it; none is assumed installed. Mock external APIs by default; no production side effects.
- Run relevant lint, TypeScript checks, build and available tests for changes. For schema changes test contract emission and migration path against an explicitly isolated database. For auth/security test unauthorized, wrong-domain, inactive employee and cross-resource access cases. Report exact commands/results and any checks not run; never claim an unexecuted test passed.
- Use separate local/staging/production environments, least-privilege database roles, backups and tested restoration. Hosting/provider and recovery objectives remain to be decided; do not deploy or incur costs without approval.

## 12. Implementation status, roadmap and agent working agreement

1. **Completed — Foundation & Identity**: Prisma 8 workflow, unified App Router shell (`/dashboard`, `/users`, `/roles`, flat module routes), Google OIDC + PKCE (`openid-client`), approved active staff gate, SHA-256 session cookies & revocation, RBAC (`policy.ts`), audit logging (`AuditLog`), and Playwright/Node PostgreSQL test harness (`scripts/test-db.mjs`).
2. **Completed — Native POS Licensing & Devices**: 8 `Pos*` Prisma 8 tables (`20261129T0816_licensing_and_devices`), 6 backward-compatible POS client endpoints, interactive `/licensing` and `/licensing/devices/[machineId]` UI, masked-by-default keys with audited reveal, installment entitlement extensions, remote commands, and full integration + E2E tests (`tests/licensing.test.ts`, `tests/browser/workspace.spec.ts`). Operational cutover/data import from the legacy standalone server remains pending.
3. **Completed — Product Catalog & CRM / Customer 360**:
   - **Product Catalog**: `src/modules/catalog/`, `src/components/products/`, `/products` and `/products/[id]` routes, migration `20261129T1127_product_catalogue`, currency-enforced flat bundles, append-only price/cost history, catalogue-linked lines on quotations/orders/invoices, verified via `tests/catalog.test.ts` and `tests/browser/workspace.spec.ts`. Remaining for Product management: software editions/releases, supplier links, and configurable POS packages.
   - **CRM / Customer 360**: `src/modules/crm/`, `src/components/customers/`, `/customers` and `/customers/[id]` routes, migration `20261129T1938_crm_and_expenses`, atomic single primary contact invariant (`customer_one_primary_contact`), explicit lead conversion/linking (`customer_linked` events on `SalesLead`), explicit `PosLicense` linking (masked keys only), and unified Customer 360 summary across contacts, leads, orders/invoices, licenses/devices, and gated Support summary (`support.read`), verified via `tests/crm.test.ts` (7 tests) and `tests/browser/workspace.spec.ts`. Remaining: customer-level statements and credit notes.
4. **Sales** — *pipeline slice completed*: `src/modules/sales/`, `src/components/sales/`, `/sales` routes, migration `20261129T1015_sales_pipeline`, `tests/sales.test.ts` (17 tests incl. 13 PostgreSQL integration scenarios covering RBAC, concurrency, idempotent orders, audit hygiene) and a Playwright flow. Defaults in force until confirmed: discounts above **10 %** of the subtotal need `sales.approve` from someone other than the quotation's creator; all amounts are LKR and **before tax** (no tax, shipping or FX); only the creator edits a draft (copy to revise a sent quotation); every `sales.read` holder sees all leads (no per-owner scoping); supports both free-text and catalogue-linked lines (list price locked to catalogue; cost snapshotted on quote/order lines and hidden from Sales); cancelling an order leaves the lead `won`; max 50 lines per quotation; amounts with >2 decimals are rejected, never rounded; lead estimates are not revenue. Remaining: reservations, installments, targets/commissions, tax rules, per-owner visibility, quotation PDF/e-mail.
5. **Finance Management** — *observed-funds, receivables & expenses slices completed*: `src/modules/finance/` (`money.ts` exact cents, `statement.ts` `manual-form-v1` entry validator shared with the UI preview, `service.ts` `recordStatement`, `actions.ts`), `/finance` `RecordStatementForm` UI (CSV importer removed) and `tests/finance.test.ts` (11/11 passing). Defaults in force until confirmed: entries carry `bookingDate` (`YYYY-MM-DD`), `direction` (`credit` = money in / `debit` = money out), `amount`, `description`, optional `reference`/`valueDate`/`balanceAfter`/`currency`; up to 100 entries per submission; >2 decimals rejected (never rounded); amounts ≤ 12 integer digits; currency must equal the account currency (no FX); whole submission rejected on any invalid entry or conflicting bank reference; repeated submissions (SHA-256 of normalized payload + `submissionId` per account) refused; an already-recorded bank reference with identical details is linked as a duplicate line; unreferenced entries identical to an earlier entry are saved and routed to the exception queue; account numbers stored as last 4 digits only; no segregation-of-duties rule yet between statement recorder and reviewer. **Receivables slice completed**: `src/modules/finance/receivables*.ts`, `/finance/receivables`, `/finance/invoices/[id]`, an Invoice panel on `/sales/orders/[id]`, migration `20261129T1101_receivables_invoices_claims`, `tests/receivables.test.ts` (11/11 passing incl. concurrency, bank-credit splitting, independence, reversal, audit hygiene) and a Playwright flow. **Expenses / Outgoing Cashbook slice completed**: `src/modules/finance/expenses*.ts`, `src/components/finance/expenses*.tsx`, `/finance/expenses`, `/finance/expenses/[id]`, migration `20261129T1938_crm_and_expenses`, independent approval (`finance_expense_independent`), expense dates capped at 30 days ahead, same-currency debit matching (`direction = 'debit'`), partial/split allocations and append-only reversals, verified via `tests/expenses.test.ts` (6 tests) and `tests/browser/workspace.spec.ts`. Remaining: receipt file attachments, suggested matching beyond exact amount, many-to-many reconciliation approval, credit notes and refunds, partial/instalment invoicing, tax, overdue reminders, and reporting.
6. **Completed — Support & Field Ops**: `src/modules/support/`, `src/components/support/`, `/support`, `/support/tickets/[id]`, `/support/installations/[id]`, migration `20261129T2015_support_and_field_ops`, SLA-tracked customer tickets, field installation handover gate requiring a registered `PosInstallation` (`support_install_completed`), warranty registration with month-end calendar math and partial unique active serial enforcement (`support_warranty_active_serial`), gated Support summaries on Customer 360 and Device Console (`customerSupportSummary` / `deviceSupportSummary`), verified via `tests/support.test.ts` (2 tests / 5 PostgreSQL subtests incl. concurrency & DB CHECK constraints) and Playwright E2E (`tests/browser/workspace.spec.ts`, 11/11 passing). Defaults in force until confirmed: SLA windows (`urgent` 4h, `high` 12h, `normal` 24h, `low` 72h), 30-day `expiring_soon` window in `Asia/Colombo`, manual internal notes & status workflows without external email/SMS alerts. Remaining: hardware swap RMA workflows, preventive maintenance schedules, SLA breach escalation notifications.
7. **Next — Inventory/procurement, Marketing, People/HR**: serialized hardware stock, POs, warehouse receipts & order stock reservations (`/inventory`), campaigns/attribution (`/marketing`), and employee HR/goals/reviews (`/people`) in vertical slices.
8. **Hardening & production readiness**: POS endpoint rate limiting / device auth hardening, durable outbox/scheduled jobs, observability, backups and deployment configuration.

Roadmap order guides vertical slices rather than permitting multiple modules in one unrelated change. For each task: inspect relevant code/docs; identify the smallest coherent change; preserve existing user edits and generated instructions; implement end-to-end with validations and permissions; verify; document assumptions, migration impact and remaining risks. Do not perform unrelated refactors, package upgrades, mass formatting, force pushes, destructive database operations, or production actions. Keep architecture decisions in versioned documentation when introduced. Ask for clarification when a business rule materially affects money, employee privacy, access, entitlement or irreversible operations; otherwise use a reasonable reversible default and disclose it.

Unresolved decisions: exact non-admin role/permission defaults and approval thresholds (including the 10 % Sales discount threshold and who may verify/void receivables), Sales visibility scoping and tax treatment on quotations, Google Workspace MFA & production OAuth verification, tax/invoice/rounding rules, bank statement sync/import policy beyond manual form entry, product source of truth and serialized stock policy, Support SLA windows and RMA/replacement hardware policies, legacy `pos-license-server` data migration & cutover window, telemetry retention policy beyond 30-day logs, POS endpoint device auth/rate-limiting hardening, deployment provider and backup targets. Do not claim these are implemented or approved.
