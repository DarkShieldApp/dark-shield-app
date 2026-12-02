import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { AuthProvider } from '../components/AuthProvider';
import SiteHeader from '../components/SiteHeader';
import './globals.css';

export const metadata: Metadata = {
  title: { default: 'Dark-Shield', template: '%s · Dark-Shield' },
  description:
    'Plataforma colaborativa para reportar y consultar dark patterns',
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="es">
      <body>
        <AuthProvider>
          <a className="skip" href="#content">
            Saltar al contenido
          </a>
          <SiteHeader />
          <main id="content" className="workspace" tabIndex={-1}>
            {children}
          </main>
        </AuthProvider>
      </body>
    </html>
  );
}
