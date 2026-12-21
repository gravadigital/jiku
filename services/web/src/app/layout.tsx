import './globals.scss';
import React from 'react';
import { Gabarito, IBM_Plex_Mono, Sora } from 'next/font/google';
import { cookies } from 'next/headers';
import { THEME_STORAGE_KEY } from '@/features/theme';
import { resolveTheme } from '@/features/theme/utils/themeStorage';
import Providers from './providers';

// The three families of the identity (requirement 134), downloaded by next/font at build time and
// served from the image: no request to a third party at runtime (DEC-T22). Each one declares a
// CSS variable that the semantic tier composes into --font-family-display/-ui/-mono.
const sora = Sora({
  subsets: ['latin'],
  variable: '--font-sora',
  weight: ['400', '600', '700'],
});

const gabarito = Gabarito({
  subsets: ['latin'],
  variable: '--font-gabarito',
  weight: ['400', '500', '600', '700'],
});

const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  variable: '--font-plex-mono',
  weight: ['400', '500'],
});

export const metadata = {
  description: process.env.APP_DESCRIPTION ?? 'Gestión de proyectos',
  title: process.env.APP_NAME ?? 'Jiku',
};

export default async function RootLayout({ children }: { readonly children: React.ReactNode }) {
  // Estampa data-theme en <html> ANTES de la primera pintura, leyendo la cookie reflejo
  // (jiku.theme, no la de sesión) que el ThemeProvider escribe en el navegador. Cubre las
  // cuatro rutas públicas por igual (/, /login, /login/enter, /unauthorized), porque el <html>
  // se declara acá y no en (loggedin)/layout.tsx (CA-3). Sin cookie o con valor inválido,
  // resolveTheme cae al claro por defecto.
  const cookieStore = await cookies();
  const theme = resolveTheme(cookieStore.get(THEME_STORAGE_KEY)?.value);

  return (
    // The font variables go on <html>, where :root resolves the font family tokens.
    <html
      lang="es"
      data-theme={theme}
      className={`${sora.variable} ${gabarito.variable} ${plexMono.variable}`}
    >
      <body>
        <Providers initialTheme={theme}>{children}</Providers>
      </body>
    </html>
  );
}
