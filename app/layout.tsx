import type { Metadata } from 'next';
import { IBM_Plex_Mono, Inter, Plus_Jakarta_Sans } from 'next/font/google';
import './globals.css';
import { ClinicProvider } from '@/src/context/ClinicContext';
import { Navbar } from '@/src/components/Navbar';
import { Footer } from '@/src/components/Footer';
import { SecretarySheetPreview } from '@/src/components/SecretarySheetPreview';

const jakarta = Plus_Jakarta_Sans({
  subsets: ['latin'],
  weight: ['500', '600', '700', '800'],
  variable: '--font-jakarta',
  display: 'swap',
});

const inter = Inter({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-inter',
  display: 'swap',
});

const ibmMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--font-ibm-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  title: 'White-Label Minimalist Clinic Prototype',
  description:
    'Luxury clinical SaaS platform with layered 3D doctor hero, visual photo-guided token booking, live IST clock, Hindi/English toggle, and real-time Google Sheets secretary queue.',
  openGraph: {
    title: 'White-Label Minimalist Clinic Prototype',
    description:
      'Luxury clinical SaaS platform with layered 3D doctor hero, visual photo-guided token booking, live IST clock, and real-time Google Sheets secretary queue.',
    type: 'website',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'White-Label Minimalist Clinic Prototype',
    description:
      'Luxury clinical SaaS platform with layered 3D doctor hero, visual photo-guided token booking, live IST clock, and real-time Google Sheets secretary queue.',
  },
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html
      lang="en"
      className={`${jakarta.variable} ${inter.variable} ${ibmMono.variable}`}
    >
      <body
        suppressHydrationWarning
        className="flex min-h-screen flex-col bg-[#F8FAFC] text-[#0F172A] antialiased"
      >
        <ClinicProvider>
          <Navbar />
          <main className="flex-1">{children}</main>
          <Footer />
          <SecretarySheetPreview />
        </ClinicProvider>
      </body>
    </html>
  );
}
