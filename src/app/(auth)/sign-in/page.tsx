import { Suspense } from 'react';
import { ChevronDown, CircleAlert, ShieldCheck } from 'lucide-react';
import { GoogleSignIn } from '@/components/auth/google-sign-in';

export const metadata = { title: 'Sign in' };

async function Notice({ query }: { query: Promise<{ error?: string }> }) {
  return (await query).error === 'unavailable' ? (
    <p
      role="alert"
      className="mt-6 flex gap-2.5 rounded-md border border-destructive/30 bg-destructive/[0.06] px-3 py-2.5 text-sm leading-relaxed motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-top-1"
    >
      <CircleAlert className="mt-0.5 size-4 shrink-0 text-destructive" />
      Sign-in is temporarily unavailable. Please try again in a moment.
    </p>
  ) : null;
}

const enter =
  'motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-500 motion-safe:fill-mode-both';

export default function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <section className="w-full max-w-sm">
      <p className={`${enter} inline-flex items-center gap-2 text-sm text-muted-foreground`}>
        <ShieldCheck className="size-4 text-brand-ink" strokeWidth={1.8} />
        Staff sign-in
      </p>
      <h1 className={`${enter} mt-4 motion-safe:delay-75`}>
        Sign in to Kodernet One
      </h1>
      <p
        className={`${enter} mt-3 leading-relaxed text-muted-foreground motion-safe:delay-150`}
      >
        Use your company Google account. One sign-in opens every Kodernet
        system you have access to.
      </p>

      <Suspense>
        <Notice query={searchParams} />
      </Suspense>

      <div className={`${enter} mt-8 motion-safe:delay-200`}>
        <GoogleSignIn />
        <p className="mt-3 text-xs text-muted-foreground">
          Only approved @kodernet.com accounts can sign in.
        </p>
      </div>

      <details
        className={`${enter} group mt-10 border-t pt-5 motion-safe:delay-300`}
      >
        <summary className="flex cursor-pointer list-none items-center justify-between rounded-sm text-sm font-medium [&::-webkit-details-marker]:hidden">
          Trouble signing in?
          <ChevronDown className="size-4 text-muted-foreground transition-transform duration-200 group-open:rotate-180" />
        </summary>
        <ul className="mt-3 grid gap-2.5 text-sm leading-relaxed text-muted-foreground">
          <li>Use your @kodernet.com account, not a personal Gmail address.</li>
          <li>
            New team members need an administrator to approve their account
            before the first sign-in.
          </li>
          <li>Still stuck? Ask a Kodernet administrator to check your access.</li>
        </ul>
      </details>
    </section>
  );
}
