import type { Metadata } from 'next';
import './style.css';
export const metadata: Metadata = { title: 'LoopLive Studio', description: 'Prerecorded video RTMP streaming studio' };
export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}
