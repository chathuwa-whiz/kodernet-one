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

## 2. Verified baseline (2026-11-28)

- Next.js 16.4.6 App Router, React 19.3.0, strict TypeScript, npm and `package-lock.json`.
- Tailwind CSS 4.3.3 through `@tailwindcss/turbopack`, shadcn/ui `base-luma`, Base UI (`@base-ui/react`), Lucide, `cn`, `class-variance-authority` and CSS theme tokens. Do not assume Radix primitives or Tailwind v3 configuration.
- PostgreSQL 17 in `compose.yaml`, bound locally to `127.0.0.1:5432`, database `kodernet_one`, named persistent volume. Prisma's local guide requires PostgreSQL 15+.
- Prisma 8 contract-first runtime: manifest ranges `@prisma/orm-postgres ^8.0.0-rc.25`, `prisma ^8.0.0-rc.36`, `@prisma/cli-engine ^0.10.4`. Legacy `@prisma/client` and `@prisma/adapter-pg` 7.x are also present but are not the active database runtime. Check actual lockfile/installed versions; do not silently switch ORM generations or upgrade prereleases.
- `next.config.ts` enables `cacheComponents` and `partialPrefetching`; consult installed Next.js documentation for current semantics.
- `src/prisma/contract.prisma` currently defines only `User` (auto-incrementing integer ID, unique email, nullable name and phone). Do not claim a complete identity model or business schema exists.
- `migrations/app/20261128T1722_baseline` and `20261128T1723_add_user_phone` exist, with snapshots and a `db` ref. Their presence does not prove that a running database has applied them.
- `GET /api/health/db` currently queries `db.orm.public.User.all()` and returns connection status. Prefer a bounded, non-sensitive health probe when improving it; do not fetch an entire user table for health checks.
- `src/app/page.tsx` and root metadata still contain starter content. Authentication, permissions, business modules, and automated test infrastructure are not yet implemented at this baseline. Google Cloud Identity is selected by the owner, not yet wired into the app.

Reinspect the current tree, package scripts, contract and nearby files before each task; this baseline will age.

## 3. Development commands

Run from the repository root. Use npm and the existing lockfile. Do not substitute another package manager.

```sh
npm ci
# Configure local .env first (see below).
docker compose up -d postgres
docker compose ps
npm run dev
npm run lint
npx tsc --noEmit
npm run build
```

Existing database scripts:

| Script | Actual command | Purpose |
| --- | --- | --- |
| `npm run db:generate` | `prisma contract emit` | Generate contract artifacts |
| `npm run db:init` | `prisma db init` | Initialize a new database only, following local docs |
| `npm run db:plan` | `prisma migration plan` | Plan reviewed migrations from the correct graph origin |
| `npm run db:migrate` | `prisma db migrate` | Apply reviewed migration path to an explicitly authorized database |

Use `npx prisma migration status` and current CLI help/reference before choosing a migration operation. `npm ci` runs the existing `postinstall` (`prisma skills sync || exit 0`); check whether synchronization actually succeeded if relying on it. Never assume a test script exists; inspect `package.json` first. Do not run a production migration, seed, deployment or destructive command without explicit authorization. Do not use `docker compose down -v` to troubleshoot.

Local `.env` requires `POSTGRES_PASSWORD` and `DATABASE_URL`; use a locally chosen password and a URL-encoded connection string targeting `kodernet_one`. Keep secrets outside git. `.gitignore` currently ignores `.env*`; if adding a sanitized `.env.example`, explicitly allow that file and use placeholders only. Authentication and license integration secrets will be added when implemented; document their exact names then. Never expose secrets through `NEXT_PUBLIC_*` or logs.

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

Current paths: `src/app/` (App Router pages, layouts, route handlers), `src/components/ui/` (shared primitives), `src/lib/` (shared utilities), `src/prisma/` (contract and runtime), `migrations/` (database history), `public/` (static assets). Use the existing `@/*` alias to `src/*`.

Suggested additions when required, not a claim these directories already exist:

```text
src/
  app/
    (auth)/                # Login and access-denied UI
    (dashboard)/           # Protected application shell and module pages
    api/                   # HTTP integrations, callbacks and explicit APIs
  components/              # Shared layouts, forms and UI primitives
  modules/                 # Business capabilities, introduced incrementally
    identity/              # Identity linking, sessions, authorization
    crm/                   # Customers, contacts, activity
    sales/                 # Leads, quotes, orders, invoices
    catalog/               # Products, bundles, price history
    inventory/             # Purchasing, stock and reservations
    marketing/             # Campaigns, costs, attribution
    people/                # Employee management and performance
    finance/               # Finance management and receivables
    licensing/             # License service adapter and mappings
    support/               # Tickets, installation, warranty
  lib/                     # Small genuinely shared helpers
  prisma/                  # Existing Prisma 8 files
  server/                  # Shared server-only infrastructure if needed
```

Within modules, separate validation/DTOs, use cases, domain rules and server-only persistence/adapters as complexity warrants. Use small cohesive functions; no mandatory empty layers or giant generic repository. Keep UI thin and business invariants independent of components. Reuse module services from Server Components, Server Actions and Route Handlers; never make an unnecessary HTTP call from the server to itself. Keep cross-module writes behind explicit use cases and transactional boundaries, not arbitrary mutations of another module's tables. Prefer explicit module interfaces and domain events/outbox where reliability requires them.

Server Components by default; use `'use client'` only for necessary interactivity. Mark sensitive modules server-only and ensure their imports never enter browser bundles. Use Route Handlers for external APIs, callbacks and integrations; use Server Actions where appropriate for internal form mutations, with the same authentication/authorization/validation as any HTTP endpoint. Consult installed Next.js docs for async request APIs, proxy conventions, cache boundaries and revalidation. Never cache personalized or permission-dependent data in shared caches. Do not rely on layout protection, proxy or hidden menus alone as an access-control boundary.

Prefer explicit typed input/output contracts, runtime validation at trust boundaries, bounded pagination/filtering, stable sorting, standard HTTP statuses, sanitized error responses and correlation IDs. Check compatibility before introducing libraries; do not add paid infrastructure or redundant frameworks without approval.

## 6. Google Cloud Identity and authorization (target design)

Use company-managed `@kodernet.com` Google Cloud Identity accounts for workforce sign-in, with the free tier as the cost target. This is an identity provider, not an application role database or Gmail hosting service. Do not add password-based login, public signup, a paid identity service, or a second provider unless requested.

- Create an organization-owned Google OAuth web client with Internal audience where available; configure exact development/production redirect URIs after selecting the authentication library. Request only `openid`, `email`, `profile` initially. Require MFA through the Google admin policy. Never infer a user's MFA status solely from having a Google login.
- Use a maintained compatible OAuth/OIDC library; Auth.js is a candidate, not an installed or selected dependency. Verify compatibility with Next.js 16.4.6 and Prisma 8 before adopting it. Do not assume the standard Auth.js Prisma adapter supports the contract-first runtime. Prefer a compatible/custom persistence adapter if needed, using the library's documented session contract; do not implement token cryptography from scratch.
- On the server validate token signature, issuer, audience, expiration and relevant nonce; use authorization code flow with state and PKCE as supported. Require verified email and signed `hd = kodernet.com`. A request-side `hd` hint or email suffix alone is not authorization. Use stable provider issuer + `sub` for account linking, not mutable email alone.
- Only explicitly approved, active staff may log in. No automatic privileged account provisioning for everyone in the domain. Define safe first-admin bootstrap, approved onboarding and controlled account linking; prevent account takeover from reused/changed emails. Keep local identity and employee profiles distinct, linked explicitly.
- Use secure HttpOnly cookies, appropriate SameSite/Secure flags, bounded session lifetime and server-side revocation or equivalent verified session invalidation. Check active status and current permissions at protected server entry points; invalidate existing sessions when offboarding or changing critical access. Google suspension alone is not a guarantee that local sessions immediately expire.
- Implement deny-by-default granular role/permission checks and resource-level scope. Enforce in every protected query, mutation, action, route and job. Restrict finance, HR, license secrets and device control independently. Audit privilege changes, onboarding/offboarding, approvals and sensitive operations. Never use client-supplied role claims as authority.
- Suggested roles: Owner/Admin, Sales Manager/Executive, Marketing Manager, Finance Officer, Product/Inventory Manager, Support Technician, HR Manager, Read-only Auditor. Separate duties for high-risk operations; confirm actual staffing and approval thresholds with the owner. Employee performance is not an authorization role.

Reference: https://developers.google.com/identity/openid-connect/openid-connect and https://support.google.com/cloud/answer/15549945 . The owner's Admin Console screenshot confirms access to administration, not that OAuth credentials, domain verification, MFA enforcement or the free subscription have been verified.

## 7. Business modules and invariants

| Module | Scope and essential rules |
| --- | --- |
| CRM / Customer 360 | Canonical Kodernet customer IDs, business/contact details, lead history, orders, invoices, licenses, devices and tickets. Separate prospect leads from established customers; do not match systems solely by names. |
| Sales | Pipeline, assignments, follow-ups, quotations, approvals, orders, invoices, discounts, installments, targets and commissions. Snapshot accepted prices, costs, taxes and terms; prevent duplicate order creation and unauthorized discounts. |
| Product management | Software editions, releases, hardware SKUs, services, warranties, suppliers, cost/price history and configurable bundles. Support custom POS packages. Keep product versions and historical quotes intact. |
| Inventory / procurement | Suppliers, purchase orders, receipts, stock movements, serialized hardware, reservations, fulfillment and returns. Reserve/allocate atomically; prevent negative stock and duplicate serial assignments. |
| Marketing | Online/offline campaigns, content and tasks, budgets, expenses, referrals, QR/UTM attribution, leads, conversion and ROI. Record attribution model; distinguish measured revenue from estimates; begin with manual imports rather than requiring paid APIs. |
| Employee / performance | Profiles, departments, tasks, attendance/leave, goals, work logs, role-specific metrics, reviews, incentives and appeals. Use transparent, quality-aware measures and human review; avoid covert monitoring or simplistic activity rankings. Restrict HR data. |
| Finance Management | Invoices/receivables, claimed payments, verified collections, bank statement imports, matching, exceptions, expenses, refunds and later journal entries. Separate observed funds from claims; preserve audit history. |
| Licensing / devices | Read-only external license mappings, entitlement/expiry/installment status, device health and last heartbeat first; controlled write/provision/renew commands later after security hardening. |
| Support / installation | Ticket assignment, installation jobs, warranty, service history, handover and device links. Define SLA and escalation policies, with permissions and audit. |
| Executive reporting | Consistent metric definitions across departments, date/currency filters, operational vs financial metrics, and authorization-aware drilldowns. No fabricated dashboard figures presented as real. |

Use explicit state transitions and record actor, timestamp and reason. Do not let a UI button bypass a business state machine. A typical workflow is campaign/referral -> lead -> quotation -> accepted order -> stock reservation/invoice -> payment claim -> reconciliation/approval -> license provisioning -> installation -> ongoing support. Allow exceptions and partial fulfillment according to confirmed policy.

## 8. Finance Management and financial correctness

- Distinguish invoiced amount, amount due, payment claimed, money received/verified, amount allocated, and refunds/reversals. Do not use these interchangeably in reports.
- Import statement files with file hash and bank-account/source identifiers; use stable external transaction references when available. Do not automatically discard two distinct payments merely because amount/date match. Preserve original records and normalize for matching. Limit file size, validate rows and protect sensitive bank information.
- Support partial and multiple payments per invoice, one payment across invoices, and reviewed many-to-many reconciliation as needed. Allocation and matching balances must not exceed available amounts; enforce atomicity and retry safe serialization conflicts. Do not match currencies without an explicit FX policy.
- Exact deterministic matching first; ambiguous matches go into an exception queue. Record match method/evidence/confidence, approver, timestamps, and reversal history. Require independent approval for high-risk adjustments under confirmed policy. Never auto-approve uncertain matches or double count provider settlements and bank deposits.
- Use immutable posted financial records and compensating entries/reversals; draft records may be editable under policy. If double-entry accounting is introduced, require balanced journals and defined chart of accounts. Do not claim full statutory accounting/tax compliance before professional review.
- Test duplicate imports, retries, concurrent allocations, partial payments, rounding, reversals, and unauthorized actions using synthetic data.

## 9. Integration boundaries — existing Kodernet systems

| System | Authoritative responsibility |
| --- | --- |
| Kodernet One / PostgreSQL | Kodernet company customers, staff, sales, catalog, internal stock, marketing, verified payments, support workflows and external ID mappings. |
| Existing POS license server / separate PostgreSQL | Activation keys, entitlement, license plans, installment progress, machine binding, installation telemetry and remote commands. |
| Customer Kodernet POS / Electron + SQLite and optional cloud sync | Each customer business's local sales, inventory, users and other shop operations. |

Never merge the databases or access another service's database directly. A shared PostgreSQL technology is not a shared database ownership model. Keep the existing POS and license server operational. Project reference archives (available in the project context, not assumed checked into this repository): `kodernet-pos2.0-techshop-main.zip`, `pos-license-server-main.zip`. Verify actual source/API contracts and deployed version before writing integration code. Do not embed credentials or copy entire external applications into this repo.

Existing license server archive includes `/api/keys/list`, `/api/admin/installations`, `/api/keys/generate`, `/api/keys/extend`, `/api/activate`, `/api/heartbeat`, and device command endpoints. Treat routes and response shapes as version-specific, not a guarantee about production. The archive's `POST /api/keys/extend` increments `installments_paid` and extends entitlement (or converts to lifetime); it is not a monetary ledger and is not safe to retry blindly. Never invoke it simply to record a payment. A verified payment is distinct from a license installment count.

- Phase 1: authenticated read-only adapter, stable local customer/order to external license/device mappings, minimal device snapshots, freshness timestamps, and explicit reconciliation of ambiguous legacy customer names. No raw activation keys in browser props/logs; use a stable external ID where available, protect unavoidable sensitive references.
- Phase 2: only after hardening, introduce scoped service credentials, strict device authentication, audited provisioning and idempotency contracts. Use an outbox stored atomically with the business change, durable job claims/leases, bounded exponential backoff, inbox dedupe where applicable, manual exception review, and correlation IDs. A request timeout may conceal a successful external action: reconcile before retrying a non-idempotent command. Never call live remote lock/unlock or provisioning endpoints during development/tests.
- Customer telemetry is not Kodernet's revenue. Minimize collected fields and retention, restrict access by support need, and redact secrets/PII. Do not replicate customer shop data by default. Device operations with potentially disruptive effects require explicit authorization and audit.
- Select a durable job execution mechanism appropriate to hosting; do not assume background loops survive serverless Next.js request lifetimes. Start with simple database-backed jobs and an explicitly scheduled runner when needed; no mandatory Redis, Kafka or paid queues.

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

## 12. Implementation order and agent working agreement

1. Foundation: confirm dev database and Prisma 8 workflow; replace starter UI; implement Google OIDC, approved staff, sessions, roles/permissions, audit and protected shell.
2. CRM and catalog: customer/contact lifecycle, products, software/hardware/services, bundle builder and price history.
3. Sales: lead -> quotation -> order -> invoice; define state transitions, pricing, reservations and payment claims.
4. Finance Management: statement import, dedupe, payment allocation, exact matching, exception review and reporting.
5. Existing license server read-only integration, customer mapping, device status and support/installations.
6. Inventory/procurement, marketing, employee goals/tasks/reviews and executive reporting in vertical slices.
7. Hardened write integration, provisioning, durable jobs, tests, observability and production readiness.

Order is a suggested roadmap, not permission to implement all modules in one change. For each task: inspect relevant code/docs; identify the smallest coherent change; preserve existing user edits and generated instructions; implement end-to-end with validations and permissions; verify; document assumptions, migration impact and remaining risks. Do not perform unrelated refactors, package upgrades, mass formatting, force pushes, destructive database operations, or production actions. Keep architecture decisions in versioned documentation when introduced. Ask for clarification when a business rule materially affects money, employee privacy, access, entitlement or irreversible operations; otherwise use a reasonable reversible default and disclose it.

Unresolved decisions: final authentication library/session persistence, exact staff approval/role matrix, OAuth client configuration, tax/invoice/rounding rules, bank export formats and approval thresholds, product source of truth and stock policy, telemetry retention, license server authentication/idempotency changes, deployment provider and backup targets. Do not claim these are implemented or approved.
