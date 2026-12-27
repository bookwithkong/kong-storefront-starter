import Link from 'next/link'
import { SiteFooter, SiteHeader } from '@/components/site-chrome'
import { buttonClass } from '@/components/ui/button'

/**
 * Any address this site does not have: a mistyped link, a hidden or
 * unpublished product, a code that never existed.
 *
 * In the site's own chrome rather than Next's bare default, so a guest who
 * lands here is still plainly on the operator's site and one tap from
 * the catalogue.
 */
export default function NotFound() {
  return (
    <>
      <SiteHeader />
      <main className="mx-auto w-full max-w-2xl flex-1 px-6 py-24">
        <h1 className="font-display text-4xl leading-tight">That page isn&rsquo;t here</h1>
        <p className="mt-4 text-lg text-muted">
          It may have moved, or it may no longer be on sale.
        </p>
        <div className="mt-10 flex flex-wrap items-center gap-6">
          <Link href="/" className={buttonClass({ size: 'lg' })}>
            See what&rsquo;s on offer
          </Link>
          <Link href="/manage" className="font-medium underline underline-offset-4">
            Manage a booking
          </Link>
        </div>
      </main>
      <SiteFooter />
    </>
  )
}
