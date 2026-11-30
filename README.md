# Kodernet One

Kodernet One is the internal employee workspace for Kodernet. Google Cloud Identity authenticates the workforce. Kodernet One manages employee records, sessions, business roles, permissions and access audits.

## Run locally

Use npm with the committed lockfile. The verified development runtime is Node 22.23.1, Next.js 16.4.6, Prisma PostgreSQL 8.0.0-rc.25 and PostgreSQL 17. Use a separate database per environment.

1. Run `npm ci`. For a new checkout copy `.env.example` to `.env` and supply the local values below. Preserve an existing `.env`.
2. Run `docker compose up -d postgres` and `docker compose ps`. The Compose service binds to loopback on port 5432.
3. Check the target and the path using `npx prisma migration status` and `npx prisma db migrate --show`. On an authorized local development database, run `npm run db:migrate`, then `npx prisma db verify`. Both a fresh database and an upgrade from the existing phone migration are supported. Existing users keep their IDs, contact data and pending access.
4. Configure the Google web client. Run `npm run dev -- --hostname localhost` and open [the local workspace](http://localhost:3000). The health endpoint is `GET /api/health/db`.
5. Sign in with your managed Google account.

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

## Employee onboarding

1. An administrator creates the employee’s `@kodernet.com` account in Google Admin Console and provides their company email and initial password.
2. The employee signs in to Google and completes the required account setup.
3. The employee opens Kodernet One and selects **Continue with Google**. Their first successful sign-in creates their employee record and opens their dashboard.

## Managing employee access

New employees appear in **Users** with the role **Unassigned**. Select an employee to grant a role or assign a department. Configure departments in **People** and role permissions in **Roles**. Business modules require their respective permissions. Changing role membership revokes that employee’s sessions so the next sign-in reflects the change.

For offboarding, disable the managed Google account to prevent future Google authentication. An existing Kodernet One session can remain valid until its eight-hour expiry. To end local access immediately, select the employee in **Users**, choose **Suspend account** and save the access change. Suspension revokes all of the employee’s local sessions.

## Exceptional identity operations

The existing installation already has an administrator. On a fresh installation, a trusted database operator can initialize the first administrator and seed roles once with `npm run identity:bootstrap`, before that administrator’s first sign-in. The command requires an independently verified Google subject and records the operator. For a confirmed identity correction on an existing active administrator, `npm run identity:repair` preserves the user ID and roles, revokes sessions and records the reason.

If an unfamiliar Google subject presents an email already present locally, sign-in is denied. An authorized operator must check the original employee record and the immutable Google identifiers with the company directory administrator. For a different person with a reassigned address, give the new employee a distinct managed address and preserve the previous employee’s account and history. For an independently verified same-person correction, the operator can run `npm run identity:repair -- --employee` with the existing employee ID, verified address, verified subject and reason. This operation can also bind a previously unlinked legacy record. That record stays restricted until an authorized administrator activates it in **Users**. The default repair mode is reserved for administrators. Keep identity evidence and tokens out of support tickets and logs.

## Session and authorization design

Google verification runs in Node Route Handlers using `openid-client`. Sign-in binds a short-lived database attempt to an HttpOnly browser cookie, state, nonce and PKCE S256. The callback atomically consumes that attempt, verifies the signed ID token against Google keys, checks the issuer, audience, expiry, nonce, verified company email and hosted domain, then resolves the exact issuer and subject. A new binding is created only after a case-insensitive check for an existing email. User, employee, binding, provisioning audit and session writes commit together under the identity lock. Returning employees retain their local ID, roles and access status. No employee password, Google access token or refresh token is retained.

The browser receives an opaque random session token. PostgreSQL holds its SHA-256 digest, issue time, absolute eight-hour expiration and revocation state. Cookies use SameSite=Lax, an explicit path and, on HTTPS, Secure and the host-only `__Host-` prefix. The loopback development origin supports HTTP. Logout requires a same-origin POST and revokes the database session.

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

For live acceptance, use a new managed test employee with the organization’s web client and MFA policy. Verify first sign-in, role assignment, sign-in after assignment and local suspension. Automated suites exercise the same callback using signed synthetic identities.
