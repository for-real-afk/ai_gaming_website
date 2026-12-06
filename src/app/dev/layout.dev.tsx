import { notFound } from 'next/navigation';

/** Mockups and previews: not part of the production site unless DEV_PAGES=on. */
export default function DevLayout({ children }: { children: React.ReactNode }) {
  if (process.env.NODE_ENV === 'production' && process.env.DEV_PAGES !== 'on') notFound();
  return children;
}
