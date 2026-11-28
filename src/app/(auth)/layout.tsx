import { ThemeToggle } from '@/components/shell/theme-toggle';

export default function AuthLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <main className="auth-layout">
      <header>
        <span className="wordmark">Kodernet One</span>
        <ThemeToggle />
      </header>
      <div className="auth-body">{children}</div>
      <footer>Employee workspace</footer>
    </main>
  );
}
