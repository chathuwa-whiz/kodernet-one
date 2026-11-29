import Link from 'next/link';
import { ThemeToggle } from '@/components/shell/theme-toggle';
import { SystemOrbit } from '@/components/auth/system-orbit';

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <div className="grid min-h-[100dvh] grid-rows-[auto_1fr_auto] bg-background">
      <header className="flex h-16 items-center justify-between border-b px-4 sm:px-8 lg:px-12">
        <Link
          href="/sign-in"
          className="flex items-baseline gap-1.5 rounded-sm text-[1.05rem] tracking-tight"
        >
          <span className="font-semibold">KODERNET</span>
          <span className="font-medium text-brand-ink">One</span>
        </Link>
        <ThemeToggle />
      </header>

      <main className="grid lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
        <div className="flex items-center justify-center px-4 py-12 sm:px-8 sm:py-16 lg:px-12 lg:py-10">
          {children}
        </div>
        <aside
          aria-label="Systems connected by Kodernet One"
          className="auth-backdrop flex items-center justify-center border-t px-4 py-14 sm:px-8 lg:border-t-0 lg:border-l lg:px-12 lg:py-10"
        >
          <SystemOrbit />
        </aside>
      </main>

      <footer className="flex flex-wrap items-center justify-between gap-x-6 gap-y-1 border-t px-4 py-4 text-xs text-muted-foreground sm:px-8 lg:px-12">
        <span>Kodernet One is for Kodernet staff only.</span>
        <a
          href="https://kodernet.com"
          className="rounded-sm underline-offset-4 hover:text-foreground hover:underline"
        >
          kodernet.com
        </a>
      </footer>
    </div>
  );
}
