import { Suspense } from 'react';
import { ArrowRight, Building2 } from 'lucide-react';
import { Button } from '@/components/ui/button';

export const metadata = { title: 'Sign in' };
async function Notice({ query }: { query: Promise<{ error?: string }> }) {
  return (await query).error === 'unavailable' ? (
    <p role="alert" className="notice">
      Sign-in is temporarily unavailable. Please try again.
    </p>
  ) : null;
}
export default function SignIn({
  searchParams,
}: {
  searchParams: Promise<{ error?: string }>;
}) {
  return (
    <section className="auth-panel">
      <Building2 size={30} strokeWidth={1.4} />
      <h1>Employee sign-in</h1>
      <p>Use your approved Kodernet Google account to open your workspace.</p>
      <Suspense>
        <Notice query={searchParams} />
      </Suspense>
      <form action="/api/auth/google/start" method="post">
        <Button className="auth-button" type="submit">
          Continue with Google <ArrowRight size={16} />
        </Button>
      </form>
      <small>Access is available to approved @kodernet.com employees.</small>
    </section>
  );
}
