import type { Metadata } from 'next';
import { Geist, Geist_Mono } from 'next/font/google';
import './globals.css';
import '@/components/shell/workspace.css';

export const metadata: Metadata = {
  title: { default: 'Kodernet One', template: '%s · Kodernet One' },
  description: 'Kodernet employee workspace',
  robots: { index: false, follow: false },
  icons: { icon: [] },
};

const geist = Geist({ subsets: ['latin'], variable: '--font-geist-sans' });
const geistMono = Geist_Mono({
  subsets: ['latin'],
  variable: '--font-geist-mono',
});

const themeScript = `try{const theme=localStorage.getItem('kodernet-theme');document.documentElement.classList.toggle('dark',theme?theme==='dark':matchMedia('(prefers-color-scheme: dark)').matches)}catch{}`;
export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="en"
      className={`${geist.variable} ${geistMono.variable}`}
      suppressHydrationWarning
    >
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeScript }} />
      </head>
      <body>{children}</body>
    </html>
  );
}
