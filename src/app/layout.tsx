import type { Metadata } from 'next';
import './globals.css';
import '@/components/shell/workspace.css';

export const metadata: Metadata = {
  title: { default: 'Kodernet One', template: '%s · Kodernet One' },
  description: 'Kodernet employee workspace',
  robots: { index: false, follow: false },
  icons: { icon: [] },
};

const themeScript = `try{const theme=localStorage.getItem('kodernet-theme');document.documentElement.classList.toggle('dark',theme?theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches)}catch{}`;
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
