// Root layout. connection() makes every page render per request, which the per-request CSP nonce needs
// (see proxy.js). "Bluff" is a working name, text only.
import { connection } from 'next/server';
import './tokens.css';
import './site.css';

export const metadata = {
  title: 'Bluff',
};

export default async function RootLayout({ children }) {
  await connection();
  return (
    <html lang="en-GB">
      <body>{children}</body>
    </html>
  );
}
