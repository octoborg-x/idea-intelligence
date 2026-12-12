import type { Metadata } from 'next'
import './globals.css'
import { Navigation } from '@/components/Navigation'

export const metadata: Metadata = {
  title: 'SaaS Opportunity Radar',
  description: 'Personal SaaS opportunity discovery and validation tool',
}

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-slate-50 dark:bg-slate-900">
        <Navigation />
        <main>{children}</main>
      </body>
    </html>
  )
}