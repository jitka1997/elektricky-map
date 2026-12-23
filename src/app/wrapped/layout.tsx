import './wrapped.css'

import { Inter, Space_Grotesk } from 'next/font/google'

// Wrapped's own two typefaces; the slides name them through these variables.
const display = Space_Grotesk({
  weight: '700',
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  variable: '--wr-display',
})
const text = Inter({
  weight: ['400', '600'],
  subsets: ['latin', 'latin-ext', 'vietnamese'],
  variable: '--wr-text',
})

export default function WrappedLayout({
  children,
}: {
  children: React.ReactNode
}) {
  return (
    <div className={`${display.variable} ${text.variable}`}>{children}</div>
  )
}
