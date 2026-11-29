import Link from 'next/link';
import { ArrowLeft, ShieldX } from 'lucide-react';

export const metadata = { title: 'Access denied' };

export default function AccessDenied() {
  return (
    <section className="w-full max-w-sm motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-2 motion-safe:duration-500">
      <span className="grid size-11 place-items-center rounded-md border border-destructive/30 bg-destructive/[0.06] text-destructive">
        <ShieldX className="size-5" strokeWidth={1.6} />
      </span>
      <h1 className="mt-6">Access denied</h1>
      <p className="mt-3 leading-relaxed text-muted-foreground">
        Your account could not access this workspace or operation. Contact your
        Kodernet administrator if you need access.
      </p>
      <Link
        href="/sign-in"
        className="group mt-8 inline-flex h-11 items-center gap-2 rounded-md border px-4 text-sm font-medium transition-colors hover:bg-muted motion-safe:active:scale-[0.985]"
      >
        <ArrowLeft className="size-4 transition-transform duration-200 motion-safe:group-hover:-translate-x-0.5" />
        Back to sign-in
      </Link>
    </section>
  );
}
