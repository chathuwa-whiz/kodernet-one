import Link from 'next/link';
import { ShieldX } from 'lucide-react';
export const metadata = { title: 'Access denied' };
export default function AccessDenied() {
  return (
    <section className="auth-panel">
      <ShieldX size={30} strokeWidth={1.4} />
      <h1>Access denied</h1>
      <p>
        Your account could not access this workspace or operation. Contact your
        Kodernet administrator if you need access.
      </p>
      <Link className="text-link" href="/sign-in">
        Return to sign-in
      </Link>
    </section>
  );
}
