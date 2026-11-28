# Kodernet One

Kodernet One is the internal employee workspace for Kodernet. Phase 1 provides managed Google sign-in, a protected dashboard, multi-role access, user and role administration, and an audit trail. The business modules shown under **Planned modules** have no operational routes.

## Run locally

Use npm with the committed lockfile. The verified development runtime is Node 22.23.1, Next.js 16.4.6, Prisma PostgreSQL 8.0.0-rc.25 and PostgreSQL 17. Use a separate database per environment.

1. Run `npm ci`. For a new checkout copy `.env.example` to `.env` and supply the local values below. Preserve an existing `.env`.
2. Run `docker compose up -d postgres` and `docker compose ps`. The Compose service binds to loopback on port 5432.
3. Check the target and the path using `npx prisma migration status` and `npx prisma db migrate --show`. On an authorized local development database, run `npm run db:migrate`, then `npx prisma db verify`. Both a fresh database and an upgrade from the existing phone migration are supported. Existing users keep their IDs, contact data and pending access.
4. Configure the Google web client, then run `npm run identity:bootstrap` once. Run `npm run dev -- --hostname localhost` and open [the local workspace](http://localhost:3000). The health endpoint is `GET /api/health/db`.
5. Sign in with the approved managed account. Use **Administration → Users** for staff, and **Administration → Roles** for role definitions and grants. Both pages require explicit permissions.

| Server setting | Value |
| --- | --- |
| `POSTGRES_PASSWORD` | Local Compose database password. On an existing volume use its established credential. |
| `DATABASE_URL` | PostgreSQL connection URL including a URL-encoded password and the intended database name. |
| `APP_ORIGIN` | Exactly `http://localhost:3000` in development. Set the canonical HTTPS origin in production. Use an origin without a path or trailing slash. |
| `GOOGLE_CLIENT_ID` | Web application client ID issued for this environment. |
| `GOOGLE_CLIENT_SECRET` | Secret for the same Google web client. |

## Configure Google Cloud Identity

1. Sign into Google Cloud Console with a Kodernet administrator and select a Kodernet organization-owned project. Open **Google Auth Platform → Branding**. Use the application name Kodernet One and organization-controlled support and developer contacts.
2. Under **Audience**, select **Internal**. If the option is unavailable, confirm the project belongs to the company Cloud organization. Under **Data Access**, configure `openid`, `email` and `profile`. Google may display the email and profile scopes as their full userinfo URLs.
3. Open **Clients → Create client → Web application**. Under **Authorized redirect URIs**, enter exactly `http://localhost:3000/api/auth/google/callback`. Save the development client ID and secret to the local environment. The application uses a server-side authorization-code exchange.
4. For a future production environment, use a dedicated client and register the exact approved HTTPS origin followed by `/api/auth/google/callback`. Configure the same origin in Kodernet One. Configure ingress and access logs to omit OAuth callback query strings and cookies.
5. In Google Admin Console, use **Security → Authentication → 2-Step Verification** to enforce MFA for the workforce group or organizational unit. Confirm enrollment and enforcement with a managed test employee. The application relies on Google to enforce this policy.

[Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect) · [Internal audience settings](https://support.google.com/cloud/answer/15549945) · [OAuth client setup](https://developers.google.com/workspace/guides/create-credentials) · [Google two-step verification](https://support.google.com/a/answer/9176657)

## First administrator and employee onboarding

An operator with trusted database access runs `npm run identity:bootstrap` interactively. Check the database host and name printed by the command. Enter the owner-approved employee name, company email and independently verified Google subject. When approving a pre-existing local account also supply its numeric user ID. Leave the ID blank for a new account.

Obtain the stable account identifier through a trusted company directory administrator or an independently verified Google ID token for that employee. Confirm the identifier and managed address with that administrator. The verifier must check token signature, audience, issuer and expiry before using a token as evidence. Keep the token and credentials out of chat, tickets, shell arguments and logs. A display name, email address or user-submitted identifier by itself is insufficient evidence.

Bootstrap creates the initial roles, permission catalog, employee, identity binding and administrator assignment in one transaction. A persistent audit record prevents a second bootstrap. A failed transaction can be retried after correcting the input. Once signed in, an administrator uses **Approve employee** with the same identity verification procedure. Enter the explicit existing ID to link a legacy row. Each local account supports one managed Google identity. An email reassignment never transfers an existing binding. A replacement Google account needs independent operator review.

An active, approved employee can see their own dashboard. Management, sales, marketing, finance, product, inventory, HR and support start without administration grants. Employees can hold several roles. Administrators can create roles and grant or remove the operation keys in the role directory. The built-in administrator role is protected. Administrators can manage other administrators. Self-modification is prohibited. Granting administrative capabilities through role definitions is reserved to administrators. Local status changes, role assignment changes and permission edits revoke sessions for affected employees. For a delegated admin UI grant, include the corresponding directory read permission.

## Session and authorization design

Google verification runs in Node Route Handlers using `openid-client`. Sign-in binds a short-lived database attempt to an HttpOnly browser cookie, state, nonce and PKCE S256. The callback atomically consumes that attempt, verifies the signed ID token against Google keys, checks the issuer, audience, expiry, nonce, verified company email and hosted domain, then resolves the exact issuer and subject. No employee password, Google access token or refresh token is retained.

The browser receives an opaque random session token. PostgreSQL holds its SHA-256 digest, issue time, absolute eight-hour expiration and revocation state. Cookies use SameSite=Lax, an explicit path and, on HTTPS, Secure and the host-only `__Host-` prefix. The loopback development origin supports HTTP. Logout requires a same-origin POST and revokes the database session. Offboarding requires an administrator to mark the local employee inactive or suspend the local account as well as suspending the managed Google account. Google-only suspension does not notify an existing Kodernet session in Phase 1.

The request-time identity lookup verifies session validity, approval, active employment and current grants in one query. The shell renders a permission-specific navigation, and each protected directory read and mutation enforces its own server-side permission. Privileged writes serialize using a PostgreSQL transaction-scoped advisory lock shared with sign-in and revocation. This makes concurrent role edits, last-administrator preservation and session issuance deterministic at startup scale. Audit records commit alongside sensitive changes. The application offers no audit edit or deletion operation. Operators should restrict database and audit access in each environment.

## Verification

Run these commands from the repository root:

```sh
npm run lint
npx tsc --noEmit
npm run build
npm run test:migration
npm test
npx playwright install chromium
npm run test:e2e
```

The database test scripts create a randomly named `kodernet_test_*` database on the loopback PostgreSQL server from `DATABASE_URL`. They need a local role with permission to create databases. They apply migrations with `--no-advance-ref` and leave the isolated databases available for inspection. Use a disposable PostgreSQL instance for recurring CI runs. The migration suite checks a populated upgrade. The integration suite checks a fresh installation, constraints exercised by bootstrap and assignments, signed OIDC responses, rejection cases, replay, access control, revocation and concurrency.

Browser tests start the production build at `http://127.0.0.1:3187` with isolated credentials, a test-only signed Google response and synthetic employees. They exercise the actual initiation route, callback, cookies, protected pages, administration forms and logout. To use an installed Chrome on Windows, set `$env:PLAYWRIGHT_CHANNEL = 'chrome'` before running `npm run test:e2e`.

For live acceptance, bootstrap the designated employee, sign in through Google in a browser, verify the dashboard and Administration links, then sign out and revisit a protected URL. Confirm the resulting sign-in/logout audit events with an authorized operator. Live acceptance needs the organization's web client, approved staff identity and MFA. Automated suites work without those credentials.
